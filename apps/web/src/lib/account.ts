import { sql } from "drizzle-orm";
import { db } from "./db";
import { getClubOptions, getSeasons } from "./data";

/** A user's club and the season they started watching. */
export interface Era {
  club: string;
  from: string;
}

/** The user's primary Premier League club and start season, or null if they haven't picked one. */
export async function getFollow(userId: string): Promise<Era | null> {
  const r = await db().execute<{ club: string; from: string }>(sql`
    select t.slug club, s.label "from"
    from user_follows f
    join competitions c on c.id = f.competition_id and c.code = 'PL'
    join teams t on t.id = f.team_id
    join seasons s on s.id = f.start_season_id
    where f.user_id = ${userId} and f.is_primary
    limit 1`);
  return r.rows[0] ?? null;
}

/**
 * Checks a club and start season picked in a form: the club must have played in the
 * Premier League, and the season can't be before its first Premier League season.
 */
export async function validEra(club: string, from: string): Promise<boolean> {
  const [clubs, seasons] = await Promise.all([getClubOptions(), getSeasons()]);
  const first = clubs.find((c) => c.slug === club)?.seasons[0];
  // Labels ("1996-97") sort in season order.
  return !!first && seasons.some((s) => s.label === from) && from >= first;
}

/** Makes `club` since `from` the user's primary club, replacing any earlier choice. */
export async function saveFollow(userId: string, era: Era): Promise<void> {
  await db().transaction(async (tx) => {
    await tx.execute(sql`
      delete from user_follows f using competitions c
      where f.user_id = ${userId} and c.id = f.competition_id and c.code = 'PL'
        and (f.is_primary or f.team_id = (select id from teams where slug = ${era.club}))`);
    const r = await tx.execute(sql`
      insert into user_follows (user_id, competition_id, team_id, start_season_id, is_primary)
      select ${userId}, c.id, t.id, s.id, true
      from competitions c, teams t, seasons s
      where c.code = 'PL' and t.slug = ${era.club} and s.label = ${era.from}
      returning 1`);
    if (r.rows.length !== 1) {
      throw new Error(`Unknown club or season: ${era.club} ${era.from}`);
    }
  });
}
