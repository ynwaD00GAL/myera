import { sql } from "drizzle-orm";
import { cacheLife } from "next/cache";
import { db } from "./db";

/**
 * All page data. Every function is cached per argument: about a minute for the
 * current season (the worker updates live scores every 2 minutes), a day for
 * finished seasons (they only change when a backfill is re-run).
 */

export interface SeasonInfo {
  id: number;
  label: string;
  startYear: number;
  status: "upcoming" | "current" | "finished";
  scorers: "none" | "partial" | "full";
  playerStats: "none" | "partial" | "full";
}

export interface TableRow {
  position: number;
  slug: string;
  name: string;
  shortName: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  pointsAdjustment: number;
  points: number;
}

export interface MatchRow {
  id: number;
  matchday: number | null;
  date: string;
  kickoffAt: Date | null;
  status: "scheduled" | "live" | "finished" | "postponed" | "abandoned" | "cancelled";
  home: { slug: string; name: string; shortName: string };
  away: { slug: string; name: string; shortName: string };
  homeScore: number | null;
  awayScore: number | null;
  homeHalfTime: number | null;
  awayHalfTime: number | null;
}

export interface ScorerRow {
  slug: string;
  name: string;
  clubs: { slug: string; shortName: string }[];
  goals: number;
  penalties: number;
}

export interface SquadRow {
  slug: string;
  name: string;
  appearances: number | null;
  starts: number | null;
  subAppearances: number | null;
  goals: number | null;
  penaltyGoals: number | null;
}

function lifetime(status: SeasonInfo["status"]) {
  if (status === "finished") cacheLife("days");
  else cacheLife("minutes");
}

const short = (name: string, shortName: string | null) => shortName ?? name;

async function seasonRow(where: ReturnType<typeof sql>): Promise<SeasonInfo | null> {
  const r = await db().execute<{ id: number; label: string; start_year: number; status: SeasonInfo["status"]; scorers: string | null; player_stats: string | null }>(sql`
    select s.id, s.label, s.start_year, s.status, c.scorers, c.player_stats
    from seasons s left join season_coverage c on c.season_id = s.id
    where ${where} limit 1`);
  const s = r.rows[0];
  if (!s) return null;
  return {
    id: s.id,
    label: s.label,
    startYear: s.start_year,
    status: s.status,
    scorers: (s.scorers ?? "none") as SeasonInfo["scorers"],
    playerStats: (s.player_stats ?? "none") as SeasonInfo["playerStats"],
  };
}

export async function getSeason(label: string): Promise<SeasonInfo | null> {
  "use cache";
  const s = await seasonRow(sql`s.label = ${label}`);
  if (s) lifetime(s.status);
  else cacheLife("minutes");
  return s;
}

export async function getCurrentSeason(): Promise<SeasonInfo | null> {
  "use cache";
  cacheLife("hours");
  return seasonRow(sql`s.status = 'current'`);
}

export interface SeasonSummary {
  label: string;
  status: SeasonInfo["status"];
  champion: { slug: string; name: string; points: number } | null;
  topScorer: { name: string; goals: number } | null;
  /** Goal scorers are complete for this season. */
  scorersComplete: boolean;
}

/** Every season, newest first, with its champion (or leader) and top scorer. */
export async function getSeasons(): Promise<SeasonSummary[]> {
  "use cache";
  cacheLife("minutes");
  const r = await db().execute<{ label: string; status: SeasonInfo["status"]; slug: string | null; name: string | null; points: number | null; scorer: string | null; goals: number | null; scorers: string | null }>(sql`
    select s.label, s.status, t.slug, t.name, ts.points, sc.name scorer, sc.goals, c.scorers
    from seasons s
    left join season_coverage c on c.season_id = s.id
    left join team_season_stats ts on ts.season_id = s.id and ts.position = 1
    left join teams t on t.id = ts.team_id
    left join lateral (
      select p.name, sum(x.goals)::int goals
      from player_team_season_stats x join players p on p.id = x.player_id
      where x.season_id = s.id and x.goals is not null
      group by p.id, p.name order by goals desc limit 1
    ) sc on true
    order by s.start_year desc`);
  // A shared first place (rare) shows the first row; the season page shows both.
  const seen = new Set<string>();
  return r.rows
    .filter((x) => (seen.has(x.label) ? false : (seen.add(x.label), true)))
    .map((x) => ({
      label: x.label,
      status: x.status,
      champion: x.slug && x.name ? { slug: x.slug, name: x.name, points: x.points ?? 0 } : null,
      topScorer: x.scorer ? { name: x.scorer, goals: x.goals ?? 0 } : null,
      scorersComplete: x.scorers === "full",
    }));
}

export async function getTable(season: SeasonInfo): Promise<TableRow[]> {
  "use cache";
  lifetime(season.status);
  const r = await db().execute<{ position: number; slug: string; name: string; short_name: string | null; played: number; won: number; drawn: number; lost: number; goals_for: number; goals_against: number; points_adjustment: number; points: number }>(sql`
    select ts.position, t.slug, t.name, t.short_name, ts.played, ts.won, ts.drawn, ts.lost,
           ts.goals_for, ts.goals_against, ts.points_adjustment, ts.points
    from team_season_stats ts join teams t on t.id = ts.team_id
    where ts.season_id = ${season.id}
    order by ts.position, ts.points desc, (ts.goals_for - ts.goals_against) desc, ts.goals_for desc, t.name`);
  return r.rows.map((x) => ({
    position: x.position,
    slug: x.slug,
    name: x.name,
    shortName: short(x.name, x.short_name),
    played: x.played,
    won: x.won,
    drawn: x.drawn,
    lost: x.lost,
    goalsFor: x.goals_for,
    goalsAgainst: x.goals_against,
    pointsAdjustment: x.points_adjustment,
    points: x.points,
  }));
}

/** Matches of a season, optionally only one club's, in kick-off order. */
export async function getMatches(season: SeasonInfo, clubSlug?: string): Promise<MatchRow[]> {
  "use cache";
  lifetime(season.status);
  const club = clubSlug ? sql`and (h.slug = ${clubSlug} or a.slug = ${clubSlug})` : sql``;
  const r = await db().execute<{ id: number; matchday: number | null; date: string; kickoff_at: Date | string | null; status: MatchRow["status"]; h_slug: string; h_name: string; h_short: string | null; a_slug: string; a_name: string; a_short: string | null; hs: number | null; as: number | null; hht: number | null; aht: number | null }>(sql`
    select m.id, m.matchday, m.match_date::text date, m.kickoff_at, m.status,
           h.slug h_slug, h.name h_name, h.short_name h_short, a.slug a_slug, a.name a_name, a.short_name a_short,
           m.home_score hs, m.away_score "as", m.home_half_time_score hht, m.away_half_time_score aht
    from matches m join teams h on h.id = m.home_team_id join teams a on a.id = m.away_team_id
    where m.season_id = ${season.id} ${club}
    order by m.match_date, m.kickoff_at nulls last, h.name`);
  return r.rows.map((x) => ({
    id: x.id,
    matchday: x.matchday,
    date: x.date,
    kickoffAt: x.kickoff_at ? new Date(x.kickoff_at) : null,
    status: x.status,
    home: { slug: x.h_slug, name: x.h_name, shortName: short(x.h_name, x.h_short) },
    away: { slug: x.a_slug, name: x.a_name, shortName: short(x.a_name, x.a_short) },
    homeScore: x.hs,
    awayScore: x.as,
    homeHalfTime: x.hht,
    awayHalfTime: x.aht,
  }));
}

export async function getTopScorers(season: SeasonInfo, limit = 20): Promise<ScorerRow[]> {
  "use cache";
  lifetime(season.status);
  const r = await db().execute<{ slug: string; name: string; clubs: { slug: string; shortName: string }[]; goals: number; penalties: number }>(sql`
    select p.slug, p.name,
           json_agg(json_build_object('slug', t.slug, 'shortName', coalesce(t.short_name, t.name)) order by x.goals desc) clubs,
           sum(x.goals)::int goals, sum(coalesce(x.penalty_goals, 0))::int penalties
    from player_team_season_stats x join players p on p.id = x.player_id join teams t on t.id = x.team_id
    where x.season_id = ${season.id} and x.goals > 0
    group by p.id, p.slug, p.name
    order by goals desc, penalties asc, p.name
    limit ${limit}`);
  return r.rows;
}

export interface ClubSeason {
  slug: string;
  name: string;
  squad: SquadRow[];
}

export async function getClubSeason(season: SeasonInfo, clubSlug: string): Promise<ClubSeason | null> {
  "use cache";
  lifetime(season.status);
  const club = await db().execute<{ id: number; slug: string; name: string }>(sql`
    select t.id, t.slug, t.name from teams t join team_seasons x on x.team_id = t.id
    where t.slug = ${clubSlug} and x.season_id = ${season.id}`);
  const t = club.rows[0];
  if (!t) return null;
  const squad = await db().execute<{ slug: string; name: string; appearances: number | null; starts: number | null; sub_appearances: number | null; goals: number | null; penalty_goals: number | null }>(sql`
    select p.slug, p.name, x.appearances, x.starts, x.sub_appearances, x.goals, x.penalty_goals
    from player_team_season_stats x join players p on p.id = x.player_id
    where x.season_id = ${season.id} and x.team_id = ${t.id}
    order by x.appearances desc nulls last, x.goals desc nulls last, p.name`);
  return {
    slug: t.slug,
    name: t.name,
    squad: squad.rows.map((x) => ({
      slug: x.slug,
      name: x.name,
      appearances: x.appearances,
      starts: x.starts,
      subAppearances: x.sub_appearances,
      goals: x.goals,
      penaltyGoals: x.penalty_goals,
    })),
  };
}

/** Clubs relegated from a season's table (3, or 4 in the 22-to-20 reduction of 1994-95). */
export function relegationPlaces(startYear: number): number {
  return startYear === 1994 ? 4 : 3;
}

/** Labels of the seasons a club played in the Premier League, newest first. */
export async function getClubSeasonLabels(clubSlug: string): Promise<string[]> {
  "use cache";
  cacheLife("hours");
  const r = await db().execute<{ label: string }>(sql`
    select s.label from seasons s join team_seasons x on x.season_id = s.id join teams t on t.id = x.team_id
    where t.slug = ${clubSlug} order by s.start_year desc`);
  return r.rows.map((x) => x.label);
}
