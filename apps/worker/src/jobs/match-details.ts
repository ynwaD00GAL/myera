import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { matchEvents, playerSourceIds, rawPayloads, seasonCoverage, seasons, type Db } from "@myera/db";
import { espnSummaryUrl, nameKey, parseEspnSummary, type EspnGoal, type EspnMatch, type EspnSide } from "@myera/sources";
import type { RunContext } from "../run.ts";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export interface OurGoal {
  id: number;
  type: "goal" | "penalty_goal" | "own_goal";
  teamId: number;
  playerId: number | null;
  name: string | null;
  minute: number | null;
}

const surname = (name: string) => nameKey(name).split(" ").at(-1) ?? "";

/**
 * Pair ESPN goals that name an assister with our goal rows (same team, same scorer, nearest
 * minute within 2). Returns our goal id -> assisting ESPN player id.
 */
export function pairAssists(espnGoals: EspnGoal[], ours: OurGoal[], teamOf: (espnTeamId: string) => number | undefined, playerOf: (espnId: string) => number | undefined): Map<number, string> {
  const out = new Map<number, string>();
  const used = new Set<number>();
  for (const g of espnGoals) {
    if (!g.assist || g.type === "own_goal") continue;
    const team = teamOf(g.teamEspnId);
    const scorer = playerOf(g.scorer.espnId);
    const cands = ours.filter(
      (o) =>
        !used.has(o.id) &&
        o.type !== "own_goal" &&
        o.teamId === team &&
        (o.playerId !== null && scorer !== undefined ? o.playerId === scorer : !!o.name && surname(o.name) === surname(g.scorer.name)),
    );
    const near = cands
      .filter((o) => o.minute === null || g.minute === null || Math.abs(o.minute - g.minute) <= 2)
      .sort((a, b) => Math.abs((a.minute ?? 0) - (g.minute ?? 0)) - Math.abs((b.minute ?? 0) - (g.minute ?? 0)))[0];
    if (near) {
      used.add(near.id);
      out.set(near.id, g.assist.espnId);
    }
  }
  return out;
}

/**
 * Seasons where ESPN gives only per-match assist counts: a side's single goal gets the
 * assist when exactly one teammate (not the scorer) has exactly one assist.
 */
export function soleAssist(side: EspnSide, ours: OurGoal[], teamId: number, playerOf: (espnId: string) => number | undefined): { goalId: number; espnId: string } | null {
  const goals = ours.filter((o) => o.teamId === teamId && o.type !== "own_goal");
  const makers = side.players.filter((p) => p.assists > 0);
  if (goals.length !== 1 || makers.length !== 1 || makers[0]!.assists !== 1) return null;
  if (goals[0]!.playerId !== null && playerOf(makers[0]!.espnId) === goals[0]!.playerId) return null;
  return { goalId: goals[0]!.id, espnId: makers[0]!.espnId };
}

/**
 * Store a match's ESPN details: assists per player (appearances.assists), bookings
 * (match_events, source espn) and the assister on our goal rows. Idempotent.
 */
export async function applyMatchDetails(tx: Tx, m: { id: number; home: number; away: number }, e: EspnMatch, playerOf: (espnId: string) => number | undefined) {
  const teamOf = (espnTeamId: string) => (espnTeamId === e.home.team.id ? m.home : espnTeamId === e.away.team.id ? m.away : undefined);
  const sides = [
    [e.home, m.home],
    [e.away, m.away],
  ] as const;

  // Assists per player in this match.
  const values = sides.flatMap(([side]) => side.players.map((p) => [playerOf(p.espnId), p.assists] as const)).filter(([id]) => id !== undefined);
  if (values.length) {
    await tx.execute(sql`
      update appearances a set assists = v.n
      from (values ${sql.join(
        values.map(([id, n]) => sql`(${id}::int, ${n}::smallint)`),
        sql`, `,
      )}) v(player_id, n)
      where a.match_id = ${m.id} and a.player_id = v.player_id`);
  }

  // Bookings.
  await tx.delete(matchEvents).where(and(eq(matchEvents.matchId, m.id), eq(matchEvents.source, "espn"), inArray(matchEvents.type, ["yellow_card", "second_yellow", "red_card"])));
  const cards = sides.flatMap(([side, teamId]) =>
    side.players.flatMap((p) =>
      p.cards.map((c) => ({ matchId: m.id, type: c.type, teamId, playerId: playerOf(p.espnId) ?? null, playerNameRaw: p.name, minute: c.minute, addedTime: c.addedTime, source: "espn" as const })),
    ),
  );
  if (cards.length) await tx.insert(matchEvents).values(cards);

  // The assister on each of our goals.
  const ours: OurGoal[] = (
    await tx
      .select({ id: matchEvents.id, type: matchEvents.type, teamId: matchEvents.teamId, playerId: matchEvents.playerId, name: matchEvents.playerNameRaw, minute: matchEvents.minute })
      .from(matchEvents)
      .where(and(eq(matchEvents.matchId, m.id), inArray(matchEvents.type, ["goal", "penalty_goal", "own_goal"])))
  ).map((o) => ({ ...o, type: o.type as OurGoal["type"] }));
  if (!ours.length) return { assistsLinked: 0, cards: cards.length };
  const links = new Map<number, number>();
  if (e.goals.some((g) => g.assist)) {
    for (const [goalId, espnId] of pairAssists(e.goals, ours, teamOf, playerOf)) {
      const id = playerOf(espnId);
      if (id !== undefined) links.set(goalId, id);
    }
  } else {
    for (const [side, teamId] of sides) {
      const one = soleAssist(side, ours, teamId, playerOf);
      const id = one ? playerOf(one.espnId) : undefined;
      if (one && id !== undefined) links.set(one.goalId, id);
    }
  }
  await tx.update(matchEvents).set({ assistPlayerId: null }).where(inArray(matchEvents.id, ours.map((o) => o.id)));
  for (const [goalId, playerId] of links) await tx.update(matchEvents).set({ assistPlayerId: playerId }).where(eq(matchEvents.id, goalId));
  return { assistsLinked: links.size, cards: cards.length };
}

/**
 * Season assist and card totals from ESPN lineups, for clubs whose every match has
 * one (the same rule as minutes). Assists only where the season has any ESPN assist
 * data at all (2001-02 has none). Updates season_coverage.assists: full when at least
 * half the goals have an assister (about two-thirds of goals are assisted at all).
 */
export async function rebuildDetailStats(db: Db, seasonId: number): Promise<void> {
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
      has_assists as (
        select coalesce(sum(a.assists), 0) > 0 ok from appearances a join matches m on m.id = a.match_id where m.season_id = ${seasonId} and a.source = 'espn'
      ),
      cards as (
        select e.team_id, e.player_id,
               count(*) filter (where e.type = 'yellow_card') yellows,
               count(*) filter (where e.type in ('second_yellow', 'red_card')) reds
        from match_events e join matches m on m.id = e.match_id
        where m.season_id = ${seasonId} and e.source = 'espn' and e.player_id is not null
        group by e.team_id, e.player_id
      ),
      totals as (
        select a.team_id, a.player_id,
               case when (select ok from has_assists) then coalesce(sum(a.assists), 0)::smallint end assists
        from appearances a join matches m on m.id = a.match_id
        where m.season_id = ${seasonId} and a.source = 'espn' and a.team_id in (select team_id from complete)
        group by a.team_id, a.player_id
      )
      update player_team_season_stats x
      set assists = t.assists, yellow_cards = coalesce(c.yellows, 0)::smallint, red_cards = coalesce(c.reds, 0)::smallint, computed_at = now()
      from totals t left join cards c on c.team_id = t.team_id and c.player_id = t.player_id
      where x.season_id = ${seasonId} and x.team_id = t.team_id and x.player_id = t.player_id`);
    await tx.execute(sql`
      insert into season_coverage (season_id, assists)
      select ${seasonId}, (case when linked = 0 then 'none' when linked * 2 >= n then 'full' else 'partial' end)::coverage_level
      from (
        select count(*) filter (where e.type <> 'own_goal') n,
               count(*) filter (where e.assist_player_id is not null) linked
        from match_events e join matches m on m.id = e.match_id
        where m.season_id = ${seasonId} and e.type in ('goal', 'penalty_goal', 'own_goal')
      ) c
      on conflict (season_id) do update set assists = excluded.assists`);
  });
}

/**
 * Assists and bookings for every match that already has an ESPN lineup, from the
 * cached summaries only (never fetches). Run after backfill-lineups; cheap to repeat.
 */
export async function backfillMatchDetails(ctx: RunContext, opts: { from?: number; to?: number } = {}) {
  const { db } = ctx;
  const playerByEspn = new Map(
    (await db.select({ ext: playerSourceIds.externalId, id: playerSourceIds.playerId }).from(playerSourceIds).where(eq(playerSourceIds.source, "espn"))).map((r) => [r.ext, r.id]),
  );
  const playerOf = (espnId: string) => playerByEspn.get(espnId);
  const seasonRows = await db
    .select({ id: seasons.id, label: seasons.label, startYear: seasons.startYear })
    .from(seasons)
    .where(sql`${seasons.startYear} between ${opts.from ?? 2001} and ${opts.to ?? 9999}`)
    .orderBy(seasons.startYear);
  const summary: Record<string, unknown>[] = [];
  for (const season of seasonRows) {
    const rows = (
      await db.execute<{ id: number; home: number; away: number; ext: string }>(sql`
        select m.id, m.home_team_id home, m.away_team_id away, x.external_id ext
        from matches m join match_source_ids x on x.match_id = m.id and x.source = 'espn'
        where m.season_id = ${season.id} and exists (select 1 from appearances a where a.match_id = m.id and a.source = 'espn')`)
    ).rows;
    if (!rows.length) continue;
    let linked = 0;
    let cards = 0;
    for (const m of rows) {
      const [cached] = await db
        .select({ body: rawPayloads.body })
        .from(rawPayloads)
        .where(and(eq(rawPayloads.source, "espn"), eq(rawPayloads.requestKey, espnSummaryUrl(m.ext)), eq(rawPayloads.httpStatus, 200)))
        .orderBy(desc(rawPayloads.fetchedAt))
        .limit(1);
      const e = cached ? parseEspnSummary(cached.body) : null;
      if (!e) continue;
      const r = await db.transaction((tx) => applyMatchDetails(tx, m, e, playerOf));
      linked += r.assistsLinked;
      cards += r.cards;
    }
    await rebuildDetailStats(db, season.id);
    const [cov] = await db.select({ assists: seasonCoverage.assists }).from(seasonCoverage).where(eq(seasonCoverage.seasonId, season.id));
    summary.push({ season: season.label, matches: rows.length, assistsLinked: linked, cards, coverage: cov?.assists });
    ctx.log(`${season.label}: ${rows.length} matches, ${linked} goals given an assister, ${cards} cards (assists coverage ${cov?.assists})`);
    ctx.count({ rowsWritten: linked + cards });
  }
  Object.assign(ctx.details, { seasons: summary });
  return summary;
}
