import { and, eq, gte, lte, sql } from "drizzle-orm";
import { matches, seasonCoverage, seasons, teams, teamSeasons, teamSourceIds } from "@myera/db";
import {
  findTeam,
  openfootballSeasonUrl,
  parseOpenfootball,
  SourceClient,
  UnknownTeamsError,
} from "@myera/sources";
import type { RunContext } from "../run.ts";
import { currentSeasonStartYear, expectedTeamCount, FIRST_PL_SEASON } from "../seasons.ts";
import { rebuildTeamSeasonStats } from "./rebuild-stats.ts";

export interface BackfillOptions {
  from?: number;
  to?: number;
  /** Re-import seasons that are already frozen. */
  force?: boolean;
  /** Fetch and validate only; write nothing except the raw cache. */
  dryRun?: boolean;
}

/**
 * Load finished seasons' results from openfootball, validate them completely,
 * write matches, then freeze the season so it is never fetched again.
 */
export async function backfillResults(ctx: RunContext, opts: BackfillOptions = {}) {
  const { db } = ctx;
  const from = opts.from ?? FIRST_PL_SEASON;
  const to = opts.to ?? currentSeasonStartYear() - 1; // openfootball is for finished seasons only
  const client = new SourceClient(db, "openfootball", { minIntervalMs: 1500, ingestRunId: ctx.runId });

  const seasonRows = await db
    .select()
    .from(seasons)
    .where(and(gte(seasons.startYear, from), lte(seasons.startYear, to)))
    .orderBy(seasons.startYear);
  if (seasonRows.length !== to - from + 1) throw new Error("season rows missing: run `seed` first");

  const teamIdBySlug = new Map((await db.select({ id: teams.id, slug: teams.slug }).from(teams)).map((t) => [t.slug, t.id]));
  const done: { season: string; matches: number; teams: number }[] = [];
  const skipped: string[] = [];
  const touched: number[] = [];

  try {
    for (const season of seasonRows) {
      if (season.frozenAt && !opts.force) {
        skipped.push(season.label);
        continue;
      }
      const url = openfootballSeasonUrl(season.startYear);
      const res = await client.get(url);
      if (res.status !== 200) throw new Error(`${season.label}: openfootball returned ${res.status} for ${url}`);
      const parsed = parseOpenfootball(res.body, season.startYear);

      // Resolve every team name before writing anything.
      const unknown = new Set<string>();
      const teamIdFor = (raw: string) => {
        const id = teamIdBySlug.get(findTeam(raw)?.slug ?? "");
        if (id === undefined) unknown.add(raw);
        return id ?? -1;
      };
      // The files omit the half-time score of 0-0 matches; it can only have been 0-0.
      const seasonHasHalfTimes = parsed.some((m) => m.halfTime);
      const rows = parsed.map((m) => ({
        ...m,
        halfTime: m.halfTime ?? (seasonHasHalfTimes && m.score?.[0] === 0 && m.score[1] === 0 ? ([0, 0] as [number, number]) : null),
        homeId: teamIdFor(m.home),
        awayId: teamIdFor(m.away),
      }));
      if (unknown.size) throw new UnknownTeamsError(unknown, season.label);

      // Validate: right number of clubs, a full double round-robin, every match dated and scored.
      const teamIds = new Set(rows.flatMap((r) => [r.homeId, r.awayId]));
      const n = expectedTeamCount(season.startYear);
      const problems: string[] = [];
      if (teamIds.size !== n) problems.push(`${teamIds.size} teams (expected ${n})`);
      if (rows.length !== n * (n - 1)) problems.push(`${rows.length} matches (expected ${n * (n - 1)})`);
      const pairs = new Set(rows.map((r) => `${r.homeId}-${r.awayId}`));
      if (pairs.size !== rows.length) problems.push(`${rows.length - pairs.size} duplicate fixtures`);
      const undated = rows.filter((r) => !r.date).length;
      const unscored = rows.filter((r) => !r.score).length;
      if (undated) problems.push(`${undated} matches without a date`);
      if (unscored) problems.push(`${unscored} matches without a score`);
      if (problems.length) throw new Error(`${season.label}: ${problems.join("; ")}`);

      const withHalfTime = rows.filter((r) => r.halfTime).length;
      done.push({ season: season.label, matches: rows.length, teams: teamIds.size });
      ctx.log(`${season.label}: ${rows.length} matches, ${teamIds.size} teams, ${withHalfTime} with half-time${res.fromCache ? " (cached)" : ""}`);
      if (opts.dryRun) continue;

      await db.transaction(async (tx) => {
        await tx
          .insert(teamSourceIds)
          .values([...new Map(rows.flatMap((r) => [[r.home, r.homeId], [r.away, r.awayId]] as const)).entries()].map(
            ([externalId, teamId]) => ({ source: "openfootball" as const, externalId, teamId }),
          ))
          .onConflictDoNothing();
        await tx
          .insert(teamSeasons)
          .values([...teamIds].map((teamId) => ({ seasonId: season.id, teamId })))
          .onConflictDoNothing();

        const frozenAt = new Date();
        await tx
          .insert(matches)
          .values(
            rows.map((r) => ({
              seasonId: season.id,
              matchDate: r.date!,
              homeTeamId: r.homeId,
              awayTeamId: r.awayId,
              status: "finished" as const,
              homeScore: r.score![0],
              awayScore: r.score![1],
              homeHalfTimeScore: r.halfTime?.[0] ?? null,
              awayHalfTimeScore: r.halfTime?.[1] ?? null,
              frozenAt,
            })),
          )
          .onConflictDoUpdate({
            target: [matches.seasonId, matches.homeTeamId, matches.awayTeamId],
            set: {
              matchDate: sql`excluded.match_date`,
              status: sql`excluded.status`,
              homeScore: sql`excluded.home_score`,
              awayScore: sql`excluded.away_score`,
              homeHalfTimeScore: sql`excluded.home_half_time_score`,
              awayHalfTimeScore: sql`excluded.away_half_time_score`,
              frozenAt: sql`excluded.frozen_at`,
            },
          });

        await tx
          .insert(seasonCoverage)
          .values({ seasonId: season.id, results: "full" })
          .onConflictDoUpdate({ target: seasonCoverage.seasonId, set: { results: "full" } });
        await tx.update(seasons).set({ status: "finished", frozenAt }).where(eq(seasons.id, season.id));
      });
      ctx.count({ rowsWritten: rows.length });
      touched.push(season.id);
    }

    if (!done.length) ctx.log(`nothing to fetch: ${skipped.length} season(s) already frozen`);
    if (touched.length) ctx.count({ rowsWritten: await rebuildTeamSeasonStats(db, touched) });
  } finally {
    ctx.count({ requests: client.stats.requests, cacheHits: client.stats.cacheHits });
    Object.assign(ctx.details, { from, to, dryRun: !!opts.dryRun, done, skipped });
  }
  return { done, skipped };
}
