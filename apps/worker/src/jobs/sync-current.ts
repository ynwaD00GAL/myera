import { eq, sql } from "drizzle-orm";
import { matches, matchSourceIds, seasonCoverage, seasons, teams, teamSeasons, teamSeasonStats, teamSourceIds } from "@myera/db";
import {
  fdMatchesUrl,
  fdStandingsUrl,
  findTeam,
  FOOTBALL_DATA_MIN_INTERVAL_MS,
  isFdOk,
  mapFdStatus,
  parseFdMatches,
  parseFdStandings,
  SourceClient,
  ukDate,
  UnknownTeamsError,
  type FdMatch,
  type FdTeam,
} from "@myera/sources";
import type { RunContext } from "../run.ts";
import { rebuildTeamSeasonStats } from "./rebuild-stats.ts";

/** A finished match is frozen (never updated again) this long after kick-off. */
const FREEZE_AFTER_MS = 3 * 86_400_000;
/** football-data.org responses kept per request (live polls change constantly). */
const KEEP_PAYLOADS = 3;

export interface SyncOptions {
  /** "live": only yesterday's and today's matches (small, for polls); "full": the whole season + standings check. */
  mode?: "live" | "full";
  now?: Date;
}

/** Our row values for one football-data.org match. */
export function toMatchValues(m: FdMatch, now: Date) {
  const ft = m.score.fullTime;
  const ht = m.score.halfTime;
  let status = mapFdStatus(m.status);
  if (status === "finished" && (ft.home === null || ft.away === null)) status = "scheduled"; // never "finished" without a score
  const noScore = status === "scheduled" || status === "postponed" || status === "cancelled";
  const frozen = status === "finished" && now.getTime() - Date.parse(m.utcDate) > FREEZE_AFTER_MS;
  return {
    matchday: m.matchday,
    matchDate: ukDate(m.utcDate),
    kickoffAt: new Date(m.utcDate),
    status,
    homeScore: noScore ? null : ft.home,
    awayScore: noScore ? null : ft.away,
    homeHalfTimeScore: noScore ? null : ht.home,
    awayHalfTimeScore: noScore ? null : ht.away,
    referee: m.referees?.find((r) => r.type === "REFEREE")?.name ?? null,
    frozenAt: frozen ? now : null,
  };
}

/** Current-season fixtures, results and live scores from football-data.org, then the table. */
export async function syncCurrentSeason(ctx: RunContext, opts: SyncOptions = {}) {
  const { db } = ctx;
  const mode = opts.mode ?? "full";
  const now = opts.now ?? new Date();
  const token = process.env.FOOTBALL_DATA_TOKEN;
  if (!token) {
    ctx.log("FOOTBALL_DATA_TOKEN is not set; skipping the current season");
    ctx.details.skipped = "no token";
    return { skipped: true };
  }
  const headers = { "x-auth-token": token };
  const client = new SourceClient(db, "football_data_org", { minIntervalMs: FOOTBALL_DATA_MIN_INTERVAL_MS, ingestRunId: ctx.runId });

  try {
    const [season] = await db.select().from(seasons).where(eq(seasons.status, "current")).limit(1);
    if (!season) throw new Error("no current season row: run `seed` first");

    const today = ukDate(now.toISOString());
    const yesterday = ukDate(new Date(now.getTime() - 86_400_000).toISOString());
    const url = mode === "live" ? fdMatchesUrl({ from: yesterday, to: today }) : fdMatchesUrl();
    const res = await client.get(url, { headers, accept: isFdOk, maxAgeMs: 60_000 });
    const fd = parseFdMatches(res.body);
    const wrong = fd.find((m) => Number(m.season.startDate.slice(0, 4)) !== season.startYear);
    if (wrong) throw new Error(`football-data.org season ${wrong.season.startDate} is not our current season ${season.label}`);

    // Resolve clubs strictly.
    const idBySlug = new Map((await db.select({ id: teams.id, slug: teams.slug }).from(teams)).map((t) => [t.slug, t.id]));
    const unknown = new Set<string>();
    const teamId = (t: FdTeam) => {
      const id = idBySlug.get((findTeam(t.name) ?? findTeam(t.shortName))?.slug ?? "");
      if (id === undefined) unknown.add(t.name);
      return id ?? -1;
    };
    const rows = fd.map((m) => ({ fd: m, home: teamId(m.homeTeam), away: teamId(m.awayTeam) }));
    if (unknown.size) throw new UnknownTeamsError(unknown, `${season.label} (football-data.org)`);
    if (mode === "full" && rows.length !== 380) throw new Error(`expected 380 fixtures, got ${rows.length}`);

    let changed = 0;
    if (rows.length) {
      await db.transaction(async (tx) => {
        const fdTeams = new Map(rows.flatMap((r) => [[r.fd.homeTeam.id, r.home], [r.fd.awayTeam.id, r.away]] as const));
        await tx
          .insert(teamSourceIds)
          .values([...fdTeams].map(([ext, id]) => ({ source: "football_data_org" as const, externalId: String(ext), teamId: id })))
          .onConflictDoNothing();
        await tx
          .insert(teamSeasons)
          .values([...new Set(fdTeams.values())].map((id) => ({ seasonId: season.id, teamId: id })))
          .onConflictDoNothing();

        const values = rows.map(({ fd: m, home, away }) => ({ seasonId: season.id, homeTeamId: home, awayTeamId: away, ...toMatchValues(m, now) }));
        // Frozen matches are never touched; others only when something actually changed.
        const written = await tx
          .insert(matches)
          .values(values)
          .onConflictDoUpdate({
            target: [matches.seasonId, matches.homeTeamId, matches.awayTeamId],
            set: {
              matchday: sql`excluded.matchday`,
              matchDate: sql`excluded.match_date`,
              kickoffAt: sql`excluded.kickoff_at`,
              status: sql`excluded.status`,
              homeScore: sql`excluded.home_score`,
              awayScore: sql`excluded.away_score`,
              homeHalfTimeScore: sql`excluded.home_half_time_score`,
              awayHalfTimeScore: sql`excluded.away_half_time_score`,
              referee: sql`excluded.referee`,
              frozenAt: sql`excluded.frozen_at`,
              updatedAt: sql`now()`,
            },
            setWhere: sql`${matches.frozenAt} is null and (
              ${matches.matchday}, ${matches.matchDate}, ${matches.kickoffAt}, ${matches.status}, ${matches.homeScore}, ${matches.awayScore},
              ${matches.homeHalfTimeScore}, ${matches.awayHalfTimeScore}, ${matches.referee}, ${matches.frozenAt}
            ) is distinct from (
              excluded.matchday, excluded.match_date, excluded.kickoff_at, excluded.status, excluded.home_score, excluded.away_score,
              excluded.home_half_time_score, excluded.away_half_time_score, excluded.referee, excluded.frozen_at
            )`,
          })
          .returning({ id: matches.id, home: matches.homeTeamId, away: matches.awayTeamId });
        changed = written.length;
        const fdIdByPair = new Map(rows.map((r) => [`${r.home}-${r.away}`, String(r.fd.id)]));
        if (written.length) {
          await tx
            .insert(matchSourceIds)
            .values(written.map((w) => ({ source: "football_data_org" as const, externalId: fdIdByPair.get(`${w.home}-${w.away}`)!, matchId: w.id })))
            .onConflictDoNothing();
        }
        await tx
          .insert(seasonCoverage)
          .values({ seasonId: season.id, results: "full" })
          .onConflictDoUpdate({ target: seasonCoverage.seasonId, set: { results: "full" } });
      });
    }

    if (changed || mode === "full") ctx.count({ rowsWritten: changed + (await rebuildTeamSeasonStats(db, [season.id])) });
    const counts = {
      fixtures: rows.length,
      finished: rows.filter((r) => r.fd.status === "FINISHED").length,
      live: rows.filter((r) => mapFdStatus(r.fd.status) === "live").length,
    };
    ctx.log(`${season.label} ${mode}: ${counts.fixtures} fixtures, ${counts.finished} finished, ${counts.live} live, ${changed} rows changed${res.fromCache ? " (cached)" : ""}`);
    Object.assign(ctx.details, { mode, ...counts, changed });

    // Cross-check our computed table against the official standings (full syncs only).
    if (mode === "full") {
      const st = parseFdStandings((await client.get(fdStandingsUrl(), { headers, accept: isFdOk, maxAgeMs: 60_000 })).body);
      const ours = new Map(
        (
          await db
            .select({ teamId: teamSeasonStats.teamId, played: teamSeasonStats.played, points: teamSeasonStats.points })
            .from(teamSeasonStats)
            .where(eq(teamSeasonStats.seasonId, season.id))
        ).map((r) => [r.teamId, r]),
      );
      const mismatches = st
        .map((s) => ({ s, o: ours.get(teamId(s.team)) }))
        .filter(({ s, o }) => !o || o.points !== s.points || o.played !== s.playedGames)
        .map(({ s, o }) => `${s.team.shortName}: official ${s.playedGames}p ${s.points}pts, ours ${o?.played ?? "-"}p ${o?.points ?? "-"}pts`);
      ctx.details.standingsMismatches = mismatches;
      ctx.log(mismatches.length ? `table differs from official standings: ${mismatches.join("; ")}` : `table matches the official standings (${st.length} clubs)`);
    }

    // Live responses change all the time: keep only the latest few per request.
    await db.execute(sql`
      delete from raw_payloads r using (
        select id, row_number() over (partition by request_key order by fetched_at desc) rn
        from raw_payloads where source = 'football_data_org'
      ) old
      where r.id = old.id and old.rn > ${KEEP_PAYLOADS}`);
    return counts;
  } finally {
    ctx.count({ requests: client.stats.requests, cacheHits: client.stats.cacheHits });
  }
}

/**
 * When to poll next: every 2 minutes while a match is (or should be) in play,
 * else 5 minutes before the next kick-off, at most 6 hours away (then a full sync).
 */
export function planNextPoll(now: Date, active: boolean, nextKickoff: Date | null): { at: Date; mode: "live" | "full" } {
  if (active) return { at: new Date(now.getTime() + 2 * 60_000), mode: "live" };
  const sixHours = now.getTime() + 6 * 3_600_000;
  const beforeKickoff = nextKickoff ? nextKickoff.getTime() - 5 * 60_000 : Number.POSITIVE_INFINITY;
  if (beforeKickoff <= sixHours) return { at: new Date(Math.max(now.getTime() + 60_000, beforeKickoff)), mode: "live" };
  return { at: new Date(sixHours), mode: "full" };
}

export async function nextPoll(db: RunContext["db"], now = new Date()) {
  const iso = now.toISOString();
  const [r] = (
    await db.execute<{ active: boolean | null; next_kickoff: string | Date | null }>(sql`
      select
        bool_or(m.status = 'live' or (m.status = 'scheduled'
          and m.kickoff_at between ${iso}::timestamptz - interval '150 minutes' and ${iso}::timestamptz + interval '5 minutes')) as active,
        min(m.kickoff_at) filter (where m.status = 'scheduled' and m.kickoff_at > ${iso}::timestamptz) as next_kickoff
      from matches m join seasons s on s.id = m.season_id
      where s.status = 'current'`)
  ).rows;
  return planNextPoll(now, !!r?.active, r?.next_kickoff ? new Date(r.next_kickoff) : null);
}
