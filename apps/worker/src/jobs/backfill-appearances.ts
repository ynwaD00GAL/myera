import { and, eq, gte, lte, sql } from "drizzle-orm";
import { playerTeamSeasonStats, seasonCoverage, seasons, teams, teamSeasons } from "@myera/db";
import { interpretApps, parseSquadStats, SourceClient, WIKI_MIN_INTERVAL_MS, type SquadStatRow } from "@myera/sources";
import type { RunContext } from "../run.ts";
import { currentSeasonStartYear, FIRST_PL_SEASON } from "../seasons.ts";
import { fetchSeasonArticles, resolvePlayers } from "./backfill-scorers.ts";
import { rebuildLineupStats } from "./backfill-lineups.ts";

export interface AppearanceOptions {
  from?: number;
  to?: number;
  force?: boolean;
  dryRun?: boolean;
}

/** Most substitutes ever allowed per team per match in the Premier League era. */
const MAX_SUBS = 5;

type Apps = { appearances: number; starts: number | null; subAppearances: number | null };

/** Turn one validated row into starts / sub appearances / total, per the table's meaning. */
export function toAppearances(r: SquadStatRow, meaning: ReturnType<typeof interpretApps>): Apps {
  if (meaning === "starts+subs") return { starts: r.a, subAppearances: r.b ?? 0, appearances: r.a + (r.b ?? 0) };
  if (meaning === "total+subs") return { starts: r.a - (r.b ?? 0), subAppearances: r.b ?? 0, appearances: r.a };
  return { starts: null, subAppearances: null, appearances: r.a };
}

const addNullable = (x: number | null, y: number | null) => (x === null || y === null ? null : x + y);

/**
 * League appearances per player per club-season from the "Appearances and goals"
 * tables of the (already cached) Wikipedia club-season articles. A club's table is
 * used only if its numbers fit 11 starters per match (see interpretApps).
 */
export async function backfillAppearances(ctx: RunContext, opts: AppearanceOptions = {}) {
  const { db } = ctx;
  const from = opts.from ?? FIRST_PL_SEASON;
  const to = opts.to ?? currentSeasonStartYear() - 1;
  const client = new SourceClient(db, "wikipedia", { minIntervalMs: WIKI_MIN_INTERVAL_MS, ingestRunId: ctx.runId });
  const summary: Record<string, unknown>[] = [];

  try {
    const seasonRows = await db
      .select({ id: seasons.id, startYear: seasons.startYear, label: seasons.label, playerStats: seasonCoverage.playerStats })
      .from(seasons)
      .leftJoin(seasonCoverage, eq(seasonCoverage.seasonId, seasons.id))
      .where(and(gte(seasons.startYear, from), lte(seasons.startYear, to)))
      .orderBy(seasons.startYear);

    for (const season of seasonRows) {
      if (season.playerStats && season.playerStats !== "none" && !opts.force) continue;
      const clubs = await db
        .select({ id: teams.id, slug: teams.slug })
        .from(teamSeasons)
        .innerJoin(teams, eq(teams.id, teamSeasons.teamId))
        .where(eq(teamSeasons.seasonId, season.id));
      const matchesPerClub = (clubs.length - 1) * 2;
      const { articles } = await fetchSeasonArticles(client, clubs, season.startYear);

      const accepted: { teamId: number; rows: (SquadStatRow & Apps)[] }[] = [];
      let exact = 0;
      for (const club of clubs) {
        const wt = articles.get(club.slug);
        if (!wt) continue;
        for (const table of parseSquadStats(wt)) {
          const meaning = interpretApps(table.rows, matchesPerClub, MAX_SUBS);
          if (!meaning) continue;
          if (interpretApps(table.rows, matchesPerClub, MAX_SUBS, 0)) exact++;
          accepted.push({
            teamId: club.id,
            rows: table.rows.map((r) => ({ ...r, ...toAppearances(r, meaning) })).filter((r) => r.appearances > 0),
          });
          break;
        }
      }

      summary.push({ season: season.label, clubs: `${accepted.length}/${clubs.length}`, exact });
      ctx.log(`${season.label}: appearances for ${accepted.length}/${clubs.length} clubs (${exact} exact)`);
      if (opts.dryRun) continue;

      const targets = new Set(accepted.flatMap((a) => a.rows.filter((r) => r.linked).map((r) => r.player)));
      const playerIds = await resolvePlayers(db, client, targets, false);
      let written = 0;
      await db.transaction(async (tx) => {
        await tx
          .update(playerTeamSeasonStats)
          .set({ appearances: null, starts: null, subAppearances: null })
          .where(eq(playerTeamSeasonStats.seasonId, season.id));
        for (const a of accepted) {
          // One row per player (someone listed twice, e.g. after returning from loan, is summed).
          const byPlayer = new Map<number, Apps>();
          for (const r of a.rows) {
            const pid = r.linked ? playerIds.get(r.player) : undefined;
            if (pid === undefined) continue;
            const prev = byPlayer.get(pid);
            byPlayer.set(
              pid,
              prev
                ? {
                    appearances: prev.appearances + r.appearances,
                    starts: addNullable(prev.starts, r.starts),
                    subAppearances: addNullable(prev.subAppearances, r.subAppearances),
                  }
                : { appearances: r.appearances, starts: r.starts, subAppearances: r.subAppearances },
            );
          }
          const values = [...byPlayer].map(([playerId, v]) => ({ seasonId: season.id, teamId: a.teamId, playerId, source: "wikipedia" as const, ...v }));
          if (!values.length) continue;
          await tx
            .insert(playerTeamSeasonStats)
            .values(values)
            .onConflictDoUpdate({
              target: [playerTeamSeasonStats.seasonId, playerTeamSeasonStats.teamId, playerTeamSeasonStats.playerId],
              set: {
                appearances: sql`excluded.appearances`,
                starts: sql`excluded.starts`,
                subAppearances: sql`excluded.sub_appearances`,
                source: "wikipedia",
                computedAt: new Date(),
              },
            });
          written += values.length;
        }
        await tx.execute(sql`delete from player_team_season_stats where season_id = ${season.id} and goals is null and appearances is null and minutes_played is null`);
        const level = accepted.length === 0 ? "none" : accepted.length === clubs.length ? "full" : "partial";
        await tx
          .insert(seasonCoverage)
          .values({ seasonId: season.id, playerStats: level })
          .onConflictDoUpdate({ target: seasonCoverage.seasonId, set: { playerStats: level } });
      });
      // ESPN lineups fill the clubs Wikipedia didn't cover (and add minutes).
      await rebuildLineupStats(db, season.id);
      ctx.count({ rowsWritten: written });
    }
  } finally {
    ctx.count({ requests: client.stats.requests, cacheHits: client.stats.cacheHits });
    Object.assign(ctx.details, { from, to, dryRun: !!opts.dryRun, seasons: summary });
  }
  return summary;
}
