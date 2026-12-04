import { and, eq, sql } from "drizzle-orm";
import { matches, pointsAdjustments, seasons, teamSeasons, teamSeasonStats, type Db } from "@myera/db";
import { computeTable } from "@myera/stats";

/** Recompute team_season_stats (the league table) for the given seasons from matches. */
export async function rebuildTeamSeasonStats(db: Db, seasonIds: readonly number[]): Promise<number> {
  let written = 0;
  for (const seasonId of seasonIds) {
    await db.transaction(async (tx) => {
      // Sequential: a transaction holds one connection, which runs one query at a time.
      const teamRows = await tx
        .select({ teamId: teamSeasons.teamId })
        .from(teamSeasons)
        .where(eq(teamSeasons.seasonId, seasonId));
      const matchRows = await tx
        .select({ home: matches.homeTeamId, away: matches.awayTeamId, hs: matches.homeScore, as: matches.awayScore })
        .from(matches)
        .where(and(eq(matches.seasonId, seasonId), eq(matches.status, "finished")));
      const adjRows = await tx
        .select({ teamId: pointsAdjustments.teamId, points: sql<number>`sum(${pointsAdjustments.points})::int` })
        .from(pointsAdjustments)
        .where(eq(pointsAdjustments.seasonId, seasonId))
        .groupBy(pointsAdjustments.teamId);

      const table = computeTable(
        matchRows.map((m) => ({ home: m.home, away: m.away, score: [m.hs!, m.as!] as const })),
        { teams: teamRows.map((t) => t.teamId), adjustments: new Map(adjRows.map((a) => [a.teamId, a.points])) },
      );

      await tx.delete(teamSeasonStats).where(eq(teamSeasonStats.seasonId, seasonId));
      if (table.length) {
        await tx.insert(teamSeasonStats).values(
          table.map(({ team, goalDifference: _gd, ...r }) => ({ ...r, seasonId, teamId: team, computedAt: new Date() })),
        );
      }
      written += table.length;
    });
  }
  return written;
}

export async function allSeasonIds(db: Db): Promise<number[]> {
  return (await db.select({ id: seasons.id }).from(seasons).orderBy(seasons.startYear)).map((s) => s.id);
}

