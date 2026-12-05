import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { appearances, matches, matchSourceIds, players, playerSourceIds, seasonCoverage, seasons, teams, teamSeasons, teamSourceIds, type Db } from "@myera/db";
import {
  ESPN_FIRST_SEASON,
  ESPN_MIN_INTERVAL_MS,
  ESPN_SITE,
  espnScheduleUrl,
  espnSummaryUrl,
  findTeam,
  isCompleteLineup,
  nameKey,
  parseEspnSchedule,
  parseEspnSummary,
  SourceClient,
  trimEspnSchedule,
  trimEspnSummary,
  UnknownTeamsError,
  type EspnLineupPlayer,
  type EspnMatch,
} from "@myera/sources";
import { withJobLock, type RunContext } from "../run.ts";
import { currentSeasonStartYear } from "../seasons.ts";
import { applyMatchDetails, rebuildDetailStats } from "./match-details.ts";

export interface LineupOptions {
  from?: number;
  to?: number;
  force?: boolean;
  dryRun?: boolean;
  /** Stop after this many requests (the daily worker run uses a budget; the rest waits for tomorrow). */
  maxRequests?: number;
}

export interface Candidate {
  id: number;
  name: string;
}

/**
 * Find our player for an ESPN name among the club-season's known players:
 * same name; else same surname and first initial; else one name contained in the
 * other ("Ronaldo" / "Cristiano Ronaldo"). Only a single match counts.
 */
export function matchPlayerName(espnName: string, candidates: readonly Candidate[]): number | null {
  const key = nameKey(espnName);
  const tokens = key.split(" ").filter(Boolean);
  if (!tokens.length) return null;
  const keyed = candidates.map((c) => ({ id: c.id, key: nameKey(c.name) }));
  const only = (xs: { id: number }[]) => (xs.length === 1 ? xs[0]!.id : null);

  const exact = only(keyed.filter((c) => c.key === key));
  if (exact !== null) return exact;
  const surname = tokens.at(-1)!;
  const initial = tokens[0]![0];
  const bySurname = only(
    keyed.filter((c) => {
      const t = c.key.split(" ");
      return t.at(-1) === surname && t[0]![0] === initial;
    }),
  );
  if (bySurname !== null) return bySurname;
  const contains = (a: string, b: string) => ` ${a} `.includes(` ${b} `);
  return only(keyed.filter((c) => contains(c.key, key) || contains(key, c.key)));
}

/** The same words in any order: "John Obi Mikel" = "Mikel John Obi". */
export const wordsKey = (name: string) => nameKey(name).split(" ").sort().join(" ");
/** Spaces and hyphens ignored: "Lee Donggook" = "Lee Dong-gook". */
export const compactKey = (name: string) => nameKey(name).replaceAll(" ", "");

function slugify(s: string): string {
  return s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/**
 * Lineups (starters, substitutes, minutes) for every match from 2001-02 on, from
 * ESPN: one schedule request per club until the season's matches are mapped, then
 * one summary per match, cached (trimmed) for good. A match is stored only if both
 * sides have 11 starters and ESPN's score equals ours.
 */
export async function backfillLineups(ctx: RunContext, opts: LineupOptions = {}) {
  // Two runs at once (e.g. the server's daily run and a manual one) would race to create the same players.
  const result = await withJobLock(ctx.db, "myera:backfill-lineups", () => runLineups(ctx, opts));
  if (result === null) {
    ctx.log("another backfill-lineups run is in progress; skipping");
    ctx.details.skipped = "locked";
    return [];
  }
  return result;
}

async function runLineups(ctx: RunContext, opts: LineupOptions) {
  const { db } = ctx;
  const from = Math.max(ESPN_FIRST_SEASON, opts.from ?? ESPN_FIRST_SEASON);
  const to = opts.to ?? currentSeasonStartYear() - 1;
  const budget = opts.maxRequests ?? Number.POSITIVE_INFINITY;
  const client = new SourceClient(db, "espn", { minIntervalMs: ESPN_MIN_INTERVAL_MS, ingestRunId: ctx.runId });
  const summary: Record<string, unknown>[] = [];
  const outOfBudget = () => client.stats.requests >= budget;

  try {
    const seasonRows = await db
      .select({ id: seasons.id, startYear: seasons.startYear, label: seasons.label, lineups: seasonCoverage.lineups })
      .from(seasons)
      .leftJoin(seasonCoverage, eq(seasonCoverage.seasonId, seasons.id))
      .where(and(gte(seasons.startYear, from), lte(seasons.startYear, to)))
      .orderBy(seasons.startYear);

    const teamIdBySlug = new Map((await db.select({ id: teams.id, slug: teams.slug }).from(teams)).map((t) => [t.slug, t.id]));
    const ourTeam = (name: string) => teamIdBySlug.get(findTeam(name)?.slug ?? "");
    const espnPlayer = new Map(
      (await db.select({ ext: playerSourceIds.externalId, id: playerSourceIds.playerId }).from(playerSourceIds).where(eq(playerSourceIds.source, "espn"))).map((r) => [r.ext, r.id]),
    );
    const allPlayers = await db.select({ id: players.id, slug: players.slug, name: players.name }).from(players);
    const slugs = new Set(allPlayers.map((p) => p.slug));
    // Whole-database fallback for names not found in the club's season squad.
    const byWords = new Map<string, number[]>();
    const byCompact = new Map<string, number[]>();
    const indexName = (id: number, name: string) => {
      for (const [map, k] of [[byWords, wordsKey(name)], [byCompact, compactKey(name)]] as const) if (k) map.set(k, [...(map.get(k) ?? []), id]);
    };
    for (const p of allPlayers) indexName(p.id, p.name);
    // Who played for each club in which seasons (for the nearby-seasons fallback).
    const clubHistory = new Map<number, (Candidate & { year: number })[]>();
    for (const r of (
      await db.execute<{ team_id: number; id: number; name: string; year: number }>(sql`
        select x.team_id, p.id, p.name, s.start_year as year from player_team_season_stats x
        join players p on p.id = x.player_id join seasons s on s.id = x.season_id`)
    ).rows) {
      clubHistory.set(r.team_id, [...(clubHistory.get(r.team_id) ?? []), { id: r.id, name: r.name, year: r.year }]);
    }

    for (const season of seasonRows) {
      if (outOfBudget()) break;
      if (season.lineups === "full" && !opts.force) continue;

      // --- 1. Map our matches to ESPN event ids. ---
      const ours = await db
        .select({ id: matches.id, home: matches.homeTeamId, away: matches.awayTeamId, hs: matches.homeScore, as: matches.awayScore, date: matches.matchDate })
        .from(matches)
        .where(and(eq(matches.seasonId, season.id), eq(matches.status, "finished")));
      if (!ours.length) continue;
      const byPair = new Map(ours.map((m) => [`${m.home}-${m.away}`, m]));
      const eventOf = new Map(
        (
          await db
            .select({ matchId: matchSourceIds.matchId, ext: matchSourceIds.externalId })
            .from(matchSourceIds)
            .where(and(eq(matchSourceIds.source, "espn"), inArray(matchSourceIds.matchId, ours.map((m) => m.id))))
        ).map((r) => [r.matchId, r.ext]),
      );
      const clubIds = (await db.select({ teamId: teamSeasons.teamId }).from(teamSeasons).where(eq(teamSeasons.seasonId, season.id))).map((r) => r.teamId);
      const espnTeam = new Map(
        (
          await db
            .select({ teamId: teamSourceIds.teamId, ext: teamSourceIds.externalId })
            .from(teamSourceIds)
            .where(and(eq(teamSourceIds.source, "espn"), inArray(teamSourceIds.teamId, clubIds)))
        ).map((r) => [r.teamId, r.ext]),
      );
      const fetched = new Set<number>();
      const unknown = new Set<string>();
      const learnTeam = async (espnId: string, name: string) => {
        const id = ourTeam(name);
        if (id === undefined) {
          unknown.add(name);
          return undefined;
        }
        if (!espnTeam.has(id)) {
          espnTeam.set(id, espnId);
          if (!opts.dryRun) await db.insert(teamSourceIds).values({ source: "espn", externalId: espnId, teamId: id }).onConflictDoNothing();
        }
        return id;
      };

      if (espnTeam.size === 0 && eventOf.size < ours.length) {
        // Bootstrap ESPN's team ids from the first matchday's scoreboard.
        const first = [...ours].sort((a, b) => a.date.localeCompare(b.date))[0]!;
        const sb = parseEspnSchedule((await client.get(`${ESPN_SITE}/scoreboard?dates=${first.date.replaceAll("-", "")}`, { store: trimEspnSchedule })).body);
        for (const e of sb.events) {
          await learnTeam(e.home.id, e.home.name);
          await learnTeam(e.away.id, e.away.name);
        }
      }
      const newEvents: { matchId: number; ext: string }[] = [];
      while (eventOf.size < ours.length && !outOfBudget()) {
        // The club with the most unmapped matches whose schedule we haven't read yet.
        const pending = clubIds
          .filter((t) => espnTeam.has(t) && !fetched.has(t))
          .map((t) => ({ t, n: ours.filter((m) => (m.home === t || m.away === t) && !eventOf.has(m.id)).length }))
          .filter((x) => x.n > 0)
          .sort((a, b) => b.n - a.n)[0];
        if (!pending) break;
        fetched.add(pending.t);
        const sched = parseEspnSchedule((await client.get(espnScheduleUrl(espnTeam.get(pending.t)!, season.startYear), { store: trimEspnSchedule })).body);
        for (const e of sched.events) {
          const home = await learnTeam(e.home.id, e.home.name);
          const away = await learnTeam(e.away.id, e.away.name);
          const m = home !== undefined && away !== undefined ? byPair.get(`${home}-${away}`) : undefined;
          if (m && !eventOf.has(m.id)) {
            eventOf.set(m.id, e.id);
            newEvents.push({ matchId: m.id, ext: e.id });
          }
        }
      }
      if (unknown.size) throw new UnknownTeamsError(unknown, `${season.label} (espn)`);
      if (newEvents.length && !opts.dryRun) {
        await db.insert(matchSourceIds).values(newEvents.map((e) => ({ source: "espn" as const, externalId: e.ext, matchId: e.matchId }))).onConflictDoNothing();
      }

      // --- 2. One summary per match without ESPN lineups yet. ---
      const done = new Set(
        (
          await db
            .selectDistinct({ matchId: appearances.matchId })
            .from(appearances)
            .where(and(eq(appearances.source, "espn"), inArray(appearances.matchId, ours.map((m) => m.id))))
        ).map((r) => r.matchId),
      );
      // Known players per club this season (from goals and appearance tables) to match ESPN names against.
      const candidates = new Map<number, Candidate[]>();
      for (const r of (
        await db.execute<{ team_id: number; id: number; name: string }>(sql`
          select x.team_id, p.id, p.name from player_team_season_stats x join players p on p.id = x.player_id where x.season_id = ${season.id}`)
      ).rows) {
        candidates.set(r.team_id, [...(candidates.get(r.team_id) ?? []), { id: r.id, name: r.name }]);
      }

      const resolve = async (p: EspnLineupPlayer, teamId: number): Promise<number> => {
        const known = espnPlayer.get(p.espnId);
        if (known !== undefined) return known;
        const claimed = new Set(espnPlayer.values());
        let id = matchPlayerName(p.name, (candidates.get(teamId) ?? []).filter((c) => !claimed.has(c.id)));
        if (id === null) {
          // Anyone else with the same name (words in any order), if only one, and not yet linked to another ESPN id.
          for (const same of [byWords.get(wordsKey(p.name)) ?? [], byCompact.get(compactKey(p.name)) ?? []]) {
            if (id === null && same.length === 1 && !claimed.has(same[0]!)) id = same[0]!;
          }
        }
        // Someone who played for this club within 3 seasons either side.
        if (id === null) {
          const nearby = new Map((clubHistory.get(teamId) ?? []).filter((c) => Math.abs(c.year - season.startYear) <= 3 && !claimed.has(c.id)).map((c) => [c.id, c]));
          id = matchPlayerName(p.name, [...nearby.values()]);
        }
        if (id === null) {
          const base = slugify(p.name) || `player-${p.espnId}`;
          let slug = base;
          for (let n = 2; slugs.has(slug); n++) slug = `${base}-${n}`;
          // The slug may still be taken by a player created since this run started: try the next one.
          for (let n = 2; id === null; n++) {
            slugs.add(slug);
            const [row] = await db.insert(players).values({ slug, name: p.name }).onConflictDoNothing({ target: players.slug }).returning({ id: players.id });
            if (row) id = row.id;
            else while (slugs.has(slug)) slug = `${base}-${n++}`;
          }
          indexName(id, p.name);
        }
        await db.insert(playerSourceIds).values({ source: "espn", externalId: p.espnId, playerId: id }).onConflictDoNothing();
        espnPlayer.set(p.espnId, id);
        return id;
      };

      let stored = done.size;
      let skipped = 0;
      let remapped = 0;
      const usable = (e: EspnMatch | null, m: (typeof ours)[number]): e is EspnMatch =>
        e !== null && isCompleteLineup(e) && e.home.score === m.hs && e.away.score === m.as && ourTeam(e.home.team.name) === m.home && ourTeam(e.away.team.name) === m.away;
      const summaryOf = async (eventId: string) => {
        const res = await client.get(espnSummaryUrl(eventId), { store: trimEspnSummary });
        return res.status === 200 ? parseEspnSummary(res.body) : null;
      };
      // ESPN sometimes lists a match twice: a junk copy (wrong score, no lineups) and the real one.
      // When the mapped event's score is wrong, look for another event that day with our teams and score.
      const scoreboards = new Map<string, ReturnType<typeof parseEspnSchedule>>();
      const findRealEvent = async (m: (typeof ours)[number]) => {
        const day = m.date.replaceAll("-", "");
        if (!scoreboards.has(day)) scoreboards.set(day, parseEspnSchedule((await client.get(`${ESPN_SITE}/scoreboard?dates=${day}`, { store: trimEspnSchedule })).body));
        return scoreboards
          .get(day)!
          .events.find((x) => x.id !== eventOf.get(m.id) && x.home.score === m.hs && x.away.score === m.as && ourTeam(x.home.name) === m.home && ourTeam(x.away.name) === m.away)?.id;
      };
      for (const m of ours) {
        if (done.has(m.id) || !eventOf.has(m.id)) continue;
        if (outOfBudget()) break;
        let e = await summaryOf(eventOf.get(m.id)!);
        if (e && (e.home.score !== m.hs || e.away.score !== m.as) && !outOfBudget()) {
          const real = await findRealEvent(m);
          if (real) {
            e = await summaryOf(real);
            if (usable(e, m)) {
              eventOf.set(m.id, real);
              remapped++;
              if (!opts.dryRun) {
                await db.transaction(async (tx) => {
                  await tx.delete(matchSourceIds).where(and(eq(matchSourceIds.source, "espn"), eq(matchSourceIds.matchId, m.id)));
                  await tx.insert(matchSourceIds).values({ source: "espn", externalId: real, matchId: m.id }).onConflictDoNothing();
                });
              }
            }
          }
        }
        if (!usable(e, m)) {
          skipped++;
          continue;
        }
        if (opts.dryRun) {
          stored++;
          continue;
        }
        const rows = [];
        for (const [side, teamId] of [[e.home, m.home], [e.away, m.away]] as const) {
          for (const p of side.players) {
            rows.push({
              matchId: m.id,
              playerId: await resolve(p, teamId),
              teamId,
              started: p.started,
              shirtNumber: p.shirtNumber,
              position: p.position,
              minutesPlayed: p.minutesPlayed,
              subOnMinute: p.subOnMinute,
              subOffMinute: p.subOffMinute,
              assists: p.assists,
              source: "espn" as const,
            });
          }
        }
        // The same player twice in one match would be an ESPN error: keep the first.
        const unique = [...new Map(rows.map((r) => [r.playerId, r])).values()];
        await db.transaction(async (tx) => {
          await tx.delete(appearances).where(and(eq(appearances.matchId, m.id), eq(appearances.source, "espn")));
          await tx.insert(appearances).values(unique);
          await applyMatchDetails(tx, m, e, (espnId) => espnPlayer.get(espnId));
        });
        stored++;
      }

      const level = stored === 0 ? "none" : stored === ours.length ? "full" : "partial";
      if (!opts.dryRun) {
        await db.insert(seasonCoverage).values({ seasonId: season.id, lineups: level }).onConflictDoUpdate({ target: seasonCoverage.seasonId, set: { lineups: level } });
        await rebuildLineupStats(db, season.id);
        await rebuildDetailStats(db, season.id);
      }
      summary.push({ season: season.label, matches: ours.length, mapped: eventOf.size, lineups: stored, skipped, remapped });
      ctx.log(`${season.label}: ${stored}/${ours.length} lineups (${eventOf.size} mapped, ${skipped} skipped${remapped ? `, ${remapped} moved to ESPN's correct duplicate` : ""})${outOfBudget() ? "; request budget used, continuing next run" : ""}`);
      ctx.count({ rowsWritten: stored - done.size });
    }
  } finally {
    ctx.count({ requests: client.stats.requests, cacheHits: client.stats.cacheHits });
    Object.assign(ctx.details, { from, to, dryRun: !!opts.dryRun, seasons: summary });
  }
  return summary;
}

/**
 * Season totals from ESPN lineups, for clubs whose every match has one: minutes for
 * every player; and appearances / starts / substitute appearances where the club has
 * no Wikipedia appearance table (Wikipedia's, already checked against 11 starters a
 * match, are kept). Rows whose appearances come from ESPN get source 'espn'. Then
 * season_coverage.playerStats is recomputed.
 */
export async function rebuildLineupStats(db: Db, seasonId: number): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(sql`
      with complete as (
        select x.team_id
        from team_seasons x
        join matches m on m.season_id = x.season_id and (m.home_team_id = x.team_id or m.away_team_id = x.team_id) and m.status = 'finished'
        left join lateral (select 1 ok from appearances a where a.match_id = m.id and a.team_id = x.team_id and a.source = 'espn' limit 1) l on true
        where x.season_id = ${seasonId}
        group by x.team_id
        having count(*) = count(l.ok)
      ),
      totals as (
        select a.team_id, a.player_id, count(*)::smallint apps, count(*) filter (where a.started)::smallint starts,
               count(*) filter (where not a.started)::smallint subs, sum(a.minutes_played)::int minutes
        from appearances a join matches m on m.id = a.match_id
        where m.season_id = ${seasonId} and a.source = 'espn' and a.team_id in (select team_id from complete)
        group by a.team_id, a.player_id
      ),
      wiki as (
        select distinct team_id from player_team_season_stats
        where season_id = ${seasonId} and appearances is not null and source = 'wikipedia'
      )
      insert into player_team_season_stats (season_id, team_id, player_id, appearances, starts, sub_appearances, minutes_played, source)
      select ${seasonId}, t.team_id, t.player_id,
             case when w.team_id is null then t.apps end,
             case when w.team_id is null then t.starts end,
             case when w.team_id is null then t.subs end,
             t.minutes, 'espn'
      from totals t left join wiki w on w.team_id = t.team_id
      on conflict (season_id, team_id, player_id) do update set
        minutes_played = excluded.minutes_played,
        appearances = coalesce(player_team_season_stats.appearances, excluded.appearances),
        starts = case when player_team_season_stats.appearances is null then excluded.starts else player_team_season_stats.starts end,
        sub_appearances = case when player_team_season_stats.appearances is null then excluded.sub_appearances else player_team_season_stats.sub_appearances end,
        source = case when player_team_season_stats.appearances is null and excluded.appearances is not null then 'espn'::data_source else player_team_season_stats.source end,
        computed_at = now()`);
    await tx.execute(sql`delete from player_team_season_stats where season_id = ${seasonId} and goals is null and appearances is null and minutes_played is null`);
    await tx.execute(sql`
      insert into season_coverage (season_id, player_stats)
      select ${seasonId}, (case when covered = 0 then 'none' when covered = clubs then 'full' else 'partial' end)::coverage_level
      from (
        select count(*) clubs,
               count(*) filter (where exists (select 1 from player_team_season_stats p where p.season_id = x.season_id and p.team_id = x.team_id and p.appearances is not null)) covered
        from team_seasons x where x.season_id = ${seasonId}
      ) c
      on conflict (season_id) do update set player_stats = excluded.player_stats`);
  });
}
