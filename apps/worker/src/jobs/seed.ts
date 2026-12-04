import { sql } from "drizzle-orm";
import { competitions, pointsAdjustments, seasons, teams, type Db } from "@myera/db";
import { PL_TEAMS } from "@myera/sources";
import { currentSeasonStartYear, FIRST_PL_SEASON, seasonLabel } from "../seasons.ts";

/**
 * Points deductions in Premier League seasons. Tables are computed from results,
 * so these are the only manual corrections needed.
 */
const POINTS_ADJUSTMENTS = [
  { season: 1996, team: "middlesbrough", points: -3, reason: "Failed to fulfil a fixture at Blackburn (Dec 1996)" },
  { season: 2009, team: "portsmouth", points: -9, reason: "Entered administration" },
  { season: 2023, team: "everton", points: -8, reason: "Profit and sustainability breaches (-6 after appeal, then -2)" },
  { season: 2023, team: "nottingham-forest", points: -4, reason: "Profit and sustainability breach" },
] as const;

/** Reference data: the competition, every season row, every club, deductions. Idempotent. */
export async function seed(db: Db, now = new Date()): Promise<{ seasons: number; teams: number }> {
  return db.transaction(async (tx) => {
    const [pl] = await tx
      .insert(competitions)
      .values({ code: "PL", name: "Premier League", country: "England" })
      .onConflictDoUpdate({ target: competitions.code, set: { name: sql`excluded.name` } })
      .returning({ id: competitions.id });

    const current = currentSeasonStartYear(now);
    const seasonRows = [];
    for (let y = FIRST_PL_SEASON; y <= current; y++) {
      seasonRows.push({
        competitionId: pl!.id,
        startYear: y,
        label: seasonLabel(y),
        status: y < current ? ("finished" as const) : ("current" as const),
      });
    }
    // Status only moves forward here (a frozen season is never reopened).
    await tx
      .insert(seasons)
      .values(seasonRows)
      .onConflictDoUpdate({
        target: [seasons.competitionId, seasons.startYear],
        set: { status: sql`excluded.status` },
        setWhere: sql`${seasons.frozenAt} is null`,
      });

    await tx
      .insert(teams)
      .values(PL_TEAMS.map(({ slug, name, shortName, tla }) => ({ slug, name, shortName, tla })))
      .onConflictDoUpdate({
        target: teams.slug,
        set: { name: sql`excluded.name`, shortName: sql`excluded.short_name`, tla: sql`excluded.tla` },
      });

    // Replace deductions wholesale: the list above is the source of truth.
    await tx.delete(pointsAdjustments);
    await tx.execute(sql`
      insert into points_adjustments (season_id, team_id, points, reason)
      select s.id, t.id, v.points, v.reason
      from (values ${sql.join(
        POINTS_ADJUSTMENTS.map((a) => sql`(${a.season}::int, ${a.team}::text, ${a.points}::int, ${a.reason}::text)`),
        sql`, `,
      )}) as v(season, team, points, reason)
      join seasons s on s.start_year = v.season and s.competition_id = ${pl!.id}
      join teams t on t.slug = v.team`);

    return { seasons: seasonRows.length, teams: PL_TEAMS.length };
  });
}
