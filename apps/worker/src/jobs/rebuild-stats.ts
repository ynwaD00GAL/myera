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


/**
 * Per-player goal totals per team and season, from match_events (own goals are not
 * the scorer's). Only goals are known for now, so the other columns stay null.
 */
export async function rebuildPlayerSeasonGoals(db: Db, seasonIds: readonly number[]): Promise<number> {
  let written = 0;
  for (const seasonId of seasonIds) {
    await db.transaction(async (tx) => {
      // Only the goal columns are rebuilt; appearances (backfill-appearances) are kept.
      await tx.execute(sql`update player_team_season_stats set goals = null, penalty_goals = null where season_id = ${seasonId}`);
      const res = await tx.execute(sql`
        insert into player_team_season_stats (season_id, team_id, player_id, goals, penalty_goals, source)
        select m.season_id, e.team_id, e.player_id,
               count(*)::smallint,
               count(*) filter (where e.type = 'penalty_goal')::smallint,
               'wikipedia'
        from match_events e join matches m on m.id = e.match_id
        where m.season_id = ${seasonId} and e.player_id is not null and e.type in ('goal', 'penalty_goal')
        group by m.season_id, e.team_id, e.player_id
        on conflict (season_id, team_id, player_id) do update
          set goals = excluded.goals, penalty_goals = excluded.penalty_goals, computed_at = now()`);
      await tx.execute(sql`delete from player_team_season_stats where season_id = ${seasonId} and goals is null and appearances is null and minutes_played is null`);
      written += res.rowCount ?? 0;
    });
  }
  return written;
}
