import { computeTable } from "@myera/stats";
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
  assists: "none" | "partial" | "full";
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
  minutes: number | null;
  goals: number | null;
  penaltyGoals: number | null;
  assists: number | null;
  yellowCards: number | null;
  redCards: number | null;
}

function lifetime(status: SeasonInfo["status"]) {
  if (status === "finished") cacheLife("days");
  else cacheLife("minutes");
}

const short = (name: string, shortName: string | null) => shortName ?? name;

async function seasonRow(where: ReturnType<typeof sql>): Promise<SeasonInfo | null> {
  const r = await db().execute<{ id: number; label: string; start_year: number; status: SeasonInfo["status"]; scorers: string | null; player_stats: string | null; assists: string | null }>(sql`
    select s.id, s.label, s.start_year, s.status, c.scorers, c.player_stats, c.assists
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
    assists: (s.assists ?? "none") as SeasonInfo["assists"],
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

export interface AssisterRow {
  slug: string;
  name: string;
  clubs: { slug: string; shortName: string }[];
  assists: number;
}

/** Most assists in a season, from ESPN's per-match player stats (2002-03 on). */
export async function getTopAssisters(season: SeasonInfo, limit = 20): Promise<AssisterRow[]> {
  "use cache";
  lifetime(season.status);
  const r = await db().execute<{ slug: string; name: string; clubs: { slug: string; shortName: string }[]; assists: number }>(sql`
    select p.slug, p.name,
           json_agg(distinct jsonb_build_object('slug', t.slug, 'shortName', coalesce(t.short_name, t.name))) clubs,
           sum(a.assists)::int assists
    from appearances a join matches m on m.id = a.match_id join players p on p.id = a.player_id join teams t on t.id = a.team_id
    where m.season_id = ${season.id} and a.assists > 0
    group by p.id, p.slug, p.name
    order by assists desc, p.name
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
  const squad = await db().execute<{ slug: string; name: string; appearances: number | null; starts: number | null; sub_appearances: number | null; minutes_played: number | null; goals: number | null; penalty_goals: number | null; assists: number | null; yellow_cards: number | null; red_cards: number | null }>(sql`
    select p.slug, p.name, x.appearances, x.starts, x.sub_appearances, x.minutes_played, x.goals, x.penalty_goals, x.assists, x.yellow_cards, x.red_cards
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
      minutes: x.minutes_played,
      goals: x.goals,
      penaltyGoals: x.penalty_goals,
      assists: x.assists,
      yellowCards: x.yellow_cards,
      redCards: x.red_cards,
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

// ---------- Your era ----------

export interface ClubOption {
  slug: string;
  name: string;
  /** Labels of the club's Premier League seasons, oldest first. */
  seasons: string[];
}

/** Every club that has played in the Premier League, with its seasons (for the era picker). */
export async function getClubOptions(): Promise<ClubOption[]> {
  "use cache";
  cacheLife("hours");
  const r = await db().execute<{ slug: string; name: string; seasons: string[] }>(sql`
    select t.slug, t.name, array_agg(s.label order by s.start_year) seasons
    from teams t join team_seasons x on x.team_id = t.id join seasons s on s.id = x.season_id
    group by t.id, t.slug, t.name order by t.name`);
  return r.rows;
}

export interface EraSeason {
  label: string;
  startYear: number;
  status: SeasonInfo["status"];
  /** null: the club wasn't in the Premier League that season. */
  row: Omit<TableRow, "slug" | "name" | "shortName"> | null;
  clubs: number;
  topScorer: { name: string; goals: number } | null;
  scorersComplete: boolean;
}

export interface EraMatch {
  label: string;
  date: string;
  home: boolean;
  opponent: { slug: string; name: string };
  for: number;
  against: number;
}

export interface EraPlayer {
  slug: string;
  name: string;
  value: number;
  seasons: number;
  first: string;
  last: string;
}

export interface Era {
  club: { slug: string; name: string };
  from: string;
  seasons: EraSeason[];
  topScorers: EraPlayer[];
  mostAppearances: EraPlayer[];
  biggestWins: EraMatch[];
  worstDefeats: EraMatch[];
  /** Some seasons in the era have incomplete scorer / appearance data. */
  scorersPartial: boolean;
  appearancesPartial: boolean;
}

/** A club's era: every season from `fromLabel` to now. null if the club or season is unknown. */
export async function getEra(clubSlug: string, fromLabel: string): Promise<Era | null> {
  "use cache";
  cacheLife("minutes");
  const head = await db().execute<{ id: number; slug: string; name: string; from_year: number | null }>(sql`
    select t.id, t.slug, t.name, (select start_year from seasons where label = ${fromLabel}) from_year
    from teams t where t.slug = ${clubSlug}`);
  const club = head.rows[0];
  if (!club || club.from_year === null) return null;
  const from = club.from_year;

  const seasons = await db().execute<{
    label: string; start_year: number; status: SeasonInfo["status"]; clubs: number; scorers: string | null;
    position: number | null; played: number; won: number; drawn: number; lost: number; goals_for: number; goals_against: number; points_adjustment: number; points: number;
    scorer: string | null; goals: number | null;
  }>(sql`
    select s.label, s.start_year, s.status, c.scorers,
           (select count(*)::int from team_seasons x where x.season_id = s.id) clubs,
           ts.position, ts.played, ts.won, ts.drawn, ts.lost, ts.goals_for, ts.goals_against, ts.points_adjustment, ts.points,
           sc.name scorer, sc.goals
    from seasons s
    left join season_coverage c on c.season_id = s.id
    left join team_season_stats ts on ts.season_id = s.id and ts.team_id = ${club.id}
    left join lateral (
      select p.name, x.goals from player_team_season_stats x join players p on p.id = x.player_id
      where x.season_id = s.id and x.team_id = ${club.id} and x.goals > 0
      order by x.goals desc, p.name limit 1
    ) sc on true
    where s.start_year >= ${from}
    order by s.start_year`);

  const playerTotals = async (column: "goals" | "appearances") => {
    const col = sql.raw(column);
    const r = await db().execute<{ slug: string; name: string; value: number; seasons: number; first: string; last: string }>(sql`
      select p.slug, p.name, sum(x.${col})::int value, count(*)::int seasons,
             min(s.label) first, max(s.label) last
      from player_team_season_stats x join players p on p.id = x.player_id join seasons s on s.id = x.season_id
      where x.team_id = ${club.id} and s.start_year >= ${from} and x.${col} > 0
      group by p.id, p.slug, p.name
      order by value desc, p.name limit 10`);
    // min/max on labels sort correctly except across the century ("1999-00" < "2000-01" holds as text).
    return r.rows;
  };

  const extremes = async (order: "win" | "loss") => {
    const margin = sql`(case when m.home_team_id = ${club.id} then m.home_score - m.away_score else m.away_score - m.home_score end)`;
    const goalsFor = sql`(case when m.home_team_id = ${club.id} then m.home_score else m.away_score end)`;
    const r = await db().execute<{ label: string; date: string; home: boolean; slug: string; name: string; f: number; a: number }>(sql`
      select s.label, m.match_date::text date, m.home_team_id = ${club.id} home, o.slug, o.name,
             ${goalsFor} f, (m.home_score + m.away_score - ${goalsFor}) a
      from matches m join seasons s on s.id = m.season_id
      join teams o on o.id = case when m.home_team_id = ${club.id} then m.away_team_id else m.home_team_id end
      where (m.home_team_id = ${club.id} or m.away_team_id = ${club.id}) and m.status = 'finished' and s.start_year >= ${from}
        and ${margin} ${order === "win" ? sql`> 0` : sql`< 0`}
      order by ${order === "win" ? sql`${margin} desc, ${goalsFor} desc` : sql`${margin} asc, ${goalsFor} asc`}, m.match_date desc
      limit 5`);
    return r.rows.map((x) => ({ label: x.label, date: x.date, home: x.home, opponent: { slug: x.slug, name: x.name }, for: x.f, against: x.a }));
  };

  const [topScorers, mostAppearances, biggestWins, worstDefeats] = await Promise.all([
    playerTotals("goals"),
    playerTotals("appearances"),
    extremes("win"),
    extremes("loss"),
  ]);

  const coverage = await db().execute<{ scorers_partial: boolean; apps_partial: boolean }>(sql`
    select bool_or(coalesce(c.scorers, 'none') <> 'full') scorers_partial,
           bool_or(coalesce(c.player_stats, 'none') <> 'full') apps_partial
    from team_seasons x join seasons s on s.id = x.season_id left join season_coverage c on c.season_id = s.id
    where x.team_id = ${club.id} and s.start_year >= ${from} and s.status = 'finished'`);

  return {
    club: { slug: club.slug, name: club.name },
    from: fromLabel,
    seasons: seasons.rows.map((x) => ({
      label: x.label,
      startYear: x.start_year,
      status: x.status,
      clubs: x.clubs,
      row:
        x.position === null
          ? null
          : {
              position: x.position,
              played: x.played,
              won: x.won,
              drawn: x.drawn,
              lost: x.lost,
              goalsFor: x.goals_for,
              goalsAgainst: x.goals_against,
              pointsAdjustment: x.points_adjustment,
              points: x.points,
            },
      topScorer: x.scorer ? { name: x.scorer, goals: x.goals ?? 0 } : null,
      scorersComplete: x.scorers === "full",
    })),
    topScorers,
    mostAppearances,
    biggestWins,
    worstDefeats,
    scorersPartial: !!coverage.rows[0]?.scorers_partial,
    appearancesPartial: !!coverage.rows[0]?.apps_partial,
  };
}

// ---------- Players ----------

export interface PlayerSeason {
  label: string;
  club: { slug: string; name: string; shortName: string };
  appearances: number | null;
  starts: number | null;
  subAppearances: number | null;
  minutes: number | null;
  goals: number | null;
  penaltyGoals: number | null;
  assists: number | null;
  scorersComplete: boolean;
}

export interface PlayerGame {
  label: string;
  date: string;
  club: { slug: string; shortName: string };
  opponent: { slug: string; shortName: string };
  home: boolean;
  for: number;
  against: number;
  goals: number;
  minutes: string;
}

export interface Player {
  slug: string;
  name: string;
  seasons: PlayerSeason[];
  /** Matches where the player scored 2 or more. */
  bigGames: PlayerGame[];
}

export async function getPlayer(slug: string): Promise<Player | null> {
  "use cache";
  cacheLife("hours");
  const p = (await db().execute<{ id: number; slug: string; name: string }>(sql`select id, slug, name from players where slug = ${slug}`)).rows[0];
  if (!p) return null;
  const seasons = await db().execute<{ label: string; slug: string; name: string; short_name: string | null; appearances: number | null; starts: number | null; sub_appearances: number | null; minutes_played: number | null; goals: number | null; penalty_goals: number | null; assists: number | null; scorers: string | null }>(sql`
    select s.label, t.slug, t.name, t.short_name, x.appearances, x.starts, x.sub_appearances, x.minutes_played, x.assists, x.goals, x.penalty_goals, c.scorers
    from player_team_season_stats x join seasons s on s.id = x.season_id join teams t on t.id = x.team_id
    left join season_coverage c on c.season_id = s.id
    where x.player_id = ${p.id}
    order by s.start_year, t.name`);
  const games = await db().execute<{ label: string; date: string; c_slug: string; c_name: string; c_short: string | null; o_slug: string; o_name: string; o_short: string | null; home: boolean; f: number; a: number; goals: number; minutes: string | null }>(sql`
    select s.label, m.match_date::text date, c.slug c_slug, c.name c_name, c.short_name c_short, o.slug o_slug, o.name o_name, o.short_name o_short,
           m.home_team_id = e.team_id home,
           case when m.home_team_id = e.team_id then m.home_score else m.away_score end f,
           case when m.home_team_id = e.team_id then m.away_score else m.home_score end a,
           count(*)::int goals,
           string_agg(e.minute::text || '''' || case when e.type = 'penalty_goal' then ' pen' else '' end, ', ' order by e.minute)
             filter (where e.minute is not null) minutes
    from match_events e join matches m on m.id = e.match_id join seasons s on s.id = m.season_id
    join teams c on c.id = e.team_id
    join teams o on o.id = case when m.home_team_id = e.team_id then m.away_team_id else m.home_team_id end
    where e.player_id = ${p.id} and e.type in ('goal', 'penalty_goal')
    group by s.label, m.id, m.match_date, c.slug, c.name, c.short_name, o.slug, o.name, o.short_name, e.team_id
    having count(*) >= 2
    order by count(*) desc, m.match_date`);
  return {
    slug: p.slug,
    name: p.name,
    seasons: seasons.rows.map((x) => ({
      label: x.label,
      club: { slug: x.slug, name: x.name, shortName: short(x.name, x.short_name) },
      appearances: x.appearances,
      starts: x.starts,
      subAppearances: x.sub_appearances,
      minutes: x.minutes_played,
      goals: x.goals,
      penaltyGoals: x.penalty_goals,
      assists: x.assists,
      scorersComplete: x.scorers === "full",
    })),
    bigGames: games.rows.map((x) => ({
      label: x.label,
      date: x.date,
      club: { slug: x.c_slug, shortName: short(x.c_name, x.c_short) },
      opponent: { slug: x.o_slug, shortName: short(x.o_name, x.o_short) },
      home: x.home,
      for: x.f,
      against: x.a,
      goals: x.goals,
      minutes: x.minutes ?? "",
    })),
  };
}

export interface PlayerHit {
  slug: string;
  name: string;
  goals: number;
  appearances: number;
  clubs: string;
  first: string;
  last: string;
}

/** Name search, or (with no query) the all-time top scorers in our data. */
export async function searchPlayers(q: string): Promise<PlayerHit[]> {
  "use cache";
  cacheLife("hours");
  const term = q.trim();
  // Accent-insensitive ("zivkovic" finds Živković) without the unaccent extension: lower() then translate() both sides.
  const from = "áàâäãåçéèêëíìîïñóòôöõøúùûüýÿæœšžćčđłńśźżğış";
  const to = "aaaaaaceeeeiiiinoooooouuuuyyaoszccdlnszzgis";
  const where = term
    ? sql`where translate(lower(p.name), ${from}, ${to}) like '%' || translate(lower(${term}), ${from}, ${to}) || '%'`
    : sql``;
  const r = await db().execute<PlayerHit & Record<string, unknown>>(sql`
    select p.slug, p.name, coalesce(sum(x.goals), 0)::int goals, coalesce(sum(x.appearances), 0)::int appearances,
           string_agg(distinct coalesce(t.short_name, t.name), ', ') clubs, min(s.label) first, max(s.label) last
    from players p join player_team_season_stats x on x.player_id = p.id
    join teams t on t.id = x.team_id join seasons s on s.id = x.season_id
    ${where}
    group by p.id, p.slug, p.name
    order by goals desc, appearances desc, p.name
    limit 50`);
  return r.rows;
}

// ---------- Match ----------

export interface MatchGoal {
  side: "home" | "away";
  type: "goal" | "penalty_goal" | "own_goal";
  player: { slug: string | null; name: string };
  assist: { slug: string; name: string } | null;
  minute: number | null;
  addedTime: number | null;
}

export interface LineupPlayer {
  slug: string;
  name: string;
  started: boolean;
  shirtNumber: number | null;
  position: string | null;
  minutes: number | null;
  subOn: number | null;
  subOff: number | null;
  assists: number | null;
  cards: { type: "yellow_card" | "second_yellow" | "red_card"; minute: number | null; addedTime: number | null }[];
}

export interface MatchMeeting {
  label: string;
  date: string;
  home: { slug: string; shortName: string };
  away: { slug: string; shortName: string };
  homeScore: number;
  awayScore: number;
}

export interface MatchDetail extends MatchRow {
  season: SeasonInfo;
  venue: string | null;
  attendance: number | null;
  referee: string | null;
  goals: MatchGoal[];
  /** Goals the scorer lists don't account for (incomplete sources). */
  unknownGoals: { home: number; away: number };
  lineups: { home: LineupPlayer[]; away: LineupPlayer[] } | null;
  meetings: MatchMeeting[];
  /** League table just before this match day (earlier dates only; points deductions left out). null on the opening day. */
  standingsBefore: { home: StandingBefore; away: StandingBefore; clubs: number } | null;
  /** Bookings and sendings-off per side (ESPN, 2001-02 on); null when the match has none recorded. */
  cards: { home: { yellow: number; red: number }; away: { yellow: number; red: number } } | null;
}

export interface StandingBefore {
  position: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalDifference: number;
  points: number;
}

/** One match by season and the two club slugs: /seasons/2006-07/matches/liverpool-v-chelsea. */
export async function getMatch(label: string, homeSlug: string, awaySlug: string): Promise<MatchDetail | null> {
  "use cache";
  const season = await getSeason(label);
  if (!season) return null;
  lifetime(season.status);
  const r = await db().execute<{ id: number; matchday: number | null; date: string; kickoff_at: Date | string | null; status: MatchRow["status"]; home_id: number; h_name: string; h_short: string | null; away_id: number; a_name: string; a_short: string | null; hs: number | null; as: number | null; hht: number | null; aht: number | null; venue: string | null; attendance: number | null; referee: string | null }>(sql`
    select m.id, m.matchday, m.match_date::text date, m.kickoff_at, m.status, m.home_team_id home_id, h.name h_name, h.short_name h_short,
           m.away_team_id away_id, a.name a_name, a.short_name a_short, m.home_score hs, m.away_score "as",
           m.home_half_time_score hht, m.away_half_time_score aht, m.venue, m.attendance, m.referee
    from matches m join teams h on h.id = m.home_team_id join teams a on a.id = m.away_team_id
    where m.season_id = ${season.id} and h.slug = ${homeSlug} and a.slug = ${awaySlug}`);
  const m = r.rows[0];
  if (!m) return null;

  const events = await db().execute<{ type: MatchGoal["type"]; team_id: number; slug: string | null; name: string | null; raw: string | null; minute: number | null; added: number | null; a_slug: string | null; a_name: string | null }>(sql`
    select e.type, e.team_id, p.slug, p.name, e.player_name_raw raw, e.minute, e.added_time added, ap.slug a_slug, ap.name a_name
    from match_events e left join players p on p.id = e.player_id left join players ap on ap.id = e.assist_player_id
    where e.match_id = ${m.id} and e.type in ('goal', 'penalty_goal', 'own_goal')
    order by e.minute nulls last, e.added_time nulls first, e.id`);
  const goals: MatchGoal[] = events.rows.map((e) => {
    const forHome = e.type === "own_goal" ? e.team_id === m.away_id : e.team_id === m.home_id;
    return { side: forHome ? "home" : "away", type: e.type, player: { slug: e.slug, name: e.name ?? e.raw ?? "Unknown" }, assist: e.a_slug && e.a_name ? { slug: e.a_slug, name: e.a_name } : null, minute: e.minute, addedTime: e.added };
  });
  const count = (side: "home" | "away") => goals.filter((g) => g.side === side).length;

  const apps = await db().execute<{ team_id: number; player_id: number; slug: string; name: string; started: boolean; shirt_number: number | null; position: string | null; minutes_played: number | null; sub_on_minute: number | null; sub_off_minute: number | null; assists: number | null }>(sql`
    select a.team_id, a.player_id, p.slug, p.name, a.started, a.shirt_number, a.position, a.minutes_played, a.sub_on_minute, a.sub_off_minute, a.assists
    from appearances a join players p on p.id = a.player_id
    where a.match_id = ${m.id}
    order by a.started desc, a.sub_on_minute nulls first,
             case left(a.position, 1) when 'G' then 0 when 'D' then 1 when 'M' then 2 when 'F' then 3 else 4 end,
             a.shirt_number nulls last, p.name`);
  const cardRows = await db().execute<{ player_id: number; type: LineupPlayer["cards"][number]["type"]; minute: number | null; added: number | null }>(sql`
    select e.player_id, e.type, e.minute, e.added_time added from match_events e
    where e.match_id = ${m.id} and e.player_id is not null and e.type in ('yellow_card', 'second_yellow', 'red_card')
    order by e.minute nulls last, e.added_time nulls first`);
  const cardsOf = (playerId: number) => cardRows.rows.filter((c) => c.player_id === playerId).map((c) => ({ type: c.type, minute: c.minute, addedTime: c.added }));
  const lineup = (teamId: number): LineupPlayer[] =>
    apps.rows
      .filter((a) => a.team_id === teamId)
      .map((a) => ({
        slug: a.slug,
        name: a.name,
        started: a.started,
        shirtNumber: a.shirt_number,
        position: a.position,
        minutes: a.minutes_played,
        subOn: a.sub_on_minute,
        subOff: a.sub_off_minute,
        assists: a.assists,
        cards: cardsOf(a.player_id),
      }));

  const meetings = await db().execute<{ label: string; date: string; h_slug: string; h_name: string; h_short: string | null; a_slug: string; a_name: string; a_short: string | null; hs: number; as: number }>(sql`
    select s.label, m.match_date::text date, h.slug h_slug, h.name h_name, h.short_name h_short, a.slug a_slug, a.name a_name, a.short_name a_short,
           m.home_score hs, m.away_score "as"
    from matches m join seasons s on s.id = m.season_id join teams h on h.id = m.home_team_id join teams a on a.id = m.away_team_id
    where m.status = 'finished' and m.id <> ${m.id}
      and ((m.home_team_id = ${m.home_id} and m.away_team_id = ${m.away_id}) or (m.home_team_id = ${m.away_id} and m.away_team_id = ${m.home_id}))
    order by m.match_date desc`);

  // Table on the morning of the match: every result from an earlier date this season.
  const earlier = await db().execute<{ home_team_id: number; away_team_id: number; home_score: number; away_score: number }>(sql`
    select home_team_id, away_team_id, home_score, away_score from matches
    where season_id = ${season.id} and status = 'finished' and match_date < ${m.date}`);
  const clubs = await db().execute<{ team_id: number }>(sql`select team_id from team_seasons where season_id = ${season.id}`);
  let standingsBefore: MatchDetail["standingsBefore"] = null;
  if (earlier.rows.length) {
    const table = computeTable(
      earlier.rows.map((x) => ({ home: x.home_team_id, away: x.away_team_id, score: [x.home_score, x.away_score] as const })),
      { teams: clubs.rows.map((c) => c.team_id) },
    );
    const pick = (teamId: number): StandingBefore => {
      const r = table.find((t) => t.team === teamId)!;
      return { position: r.position, played: r.played, won: r.won, drawn: r.drawn, lost: r.lost, goalDifference: r.goalDifference, points: r.points };
    };
    standingsBefore = { home: pick(m.home_id), away: pick(m.away_id), clubs: clubs.rows.length };
  }

  const cardCounts = await db().execute<{ team_id: number; yellow: number; red: number }>(sql`
    select team_id, count(*) filter (where type = 'yellow_card')::int yellow, count(*) filter (where type in ('second_yellow', 'red_card'))::int red
    from match_events where match_id = ${m.id} and type in ('yellow_card', 'second_yellow', 'red_card') group by team_id`);
  const cardsOfTeam = (teamId: number) => {
    const c = cardCounts.rows.find((x) => x.team_id === teamId);
    return { yellow: c?.yellow ?? 0, red: c?.red ?? 0 };
  };

  return {
    id: m.id,
    matchday: m.matchday,
    date: m.date,
    kickoffAt: m.kickoff_at ? new Date(m.kickoff_at) : null,
    status: m.status,
    home: { slug: homeSlug, name: m.h_name, shortName: short(m.h_name, m.h_short) },
    away: { slug: awaySlug, name: m.a_name, shortName: short(m.a_name, m.a_short) },
    homeScore: m.hs,
    awayScore: m.as,
    homeHalfTime: m.hht,
    awayHalfTime: m.aht,
    season,
    venue: m.venue,
    attendance: m.attendance,
    referee: m.referee,
    goals,
    unknownGoals: { home: Math.max(0, (m.hs ?? 0) - count("home")), away: Math.max(0, (m.as ?? 0) - count("away")) },
    lineups: apps.rows.length ? { home: lineup(m.home_id), away: lineup(m.away_id) } : null,
    meetings: meetings.rows.map((x) => ({
      label: x.label,
      date: x.date,
      home: { slug: x.h_slug, shortName: short(x.h_name, x.h_short) },
      away: { slug: x.a_slug, shortName: short(x.a_name, x.a_short) },
      homeScore: x.hs,
      awayScore: x.as,
    })),
    standingsBefore,
    cards: cardCounts.rows.length ? { home: cardsOfTeam(m.home_id), away: cardsOfTeam(m.away_id) } : null,
  };
}

// ---------- Goals ----------

export type GoalType = "goal" | "penalty_goal" | "own_goal";
export type GoalSort = "newest" | "oldest" | "latest";

export interface GoalFilters {
  /** Season label; omitted = every season. */
  season?: string;
  /** Goals scored for this club (own goals count for the club they were scored for). */
  club?: string;
  /** Goals conceded by this club. */
  against?: string;
  type?: GoalType;
  /** Part of the scorer's name (accents and case ignored). */
  scorer?: string;
  sort?: GoalSort;
  page?: number;
}

export interface GoalRow {
  id: number;
  season: string;
  date: string;
  home: { slug: string; shortName: string };
  away: { slug: string; shortName: string };
  homeScore: number;
  awayScore: number;
  /** The side the goal counted for. */
  side: "home" | "away";
  type: GoalType;
  scorer: { slug: string | null; name: string };
  assist: { slug: string; name: string } | null;
  minute: number | null;
  addedTime: number | null;
  /** Score straight after this goal; null unless every goal of the match is known with its minute. */
  scoreAfter: { home: number; away: number } | null;
  /** winner: put the winning side ahead for good. equaliser: levelled the score. */
  moment: "winner" | "equaliser" | null;
}

export interface GoalSummary {
  goals: number;
  penalties: number;
  ownGoals: number;
  withAssist: number;
  withMinute: number;
  /** Goals per period: 1-15, 16-30, 31-45+, 46-60, 61-75, 76-90+. */
  byPeriod: number[];
  /** Goals in the matches the filters cover (season / club / against), from the scores; null when filtering by type or scorer. */
  scored: number | null;
}

export interface GoalList {
  rows: GoalRow[];
  total: number;
  page: number;
  pageSize: number;
  summary: GoalSummary;
}

const GOALS_PAGE_SIZE = 100;
// Same folding as searchPlayers.
const FOLD_FROM = "áàâäãåçéèêëíìîïñóòôöõøúùûüýÿæœšžćčđłńśźżğış";
const FOLD_TO = "aaaaaaceeeeiiiinoooooouuuuyyaoszccdlnszzgis";

/** Every Premier League goal we have a scorer for, filtered and paged. null if the season is unknown. */
export async function getGoals(filters: GoalFilters): Promise<GoalList | null> {
  "use cache";
  let seasonId: number | null = null;
  if (filters.season) {
    const s = await getSeason(filters.season);
    if (!s) return null;
    seasonId = s.id;
    lifetime(s.status);
  } else cacheLife("minutes");
  const page = Math.max(1, Math.floor(filters.page ?? 1));
  const sort = filters.sort ?? "newest";

  // Matches in scope (season, and the clubs involved) and the goals counted per side.
  const matchScope = sql.join(
    [
      sql`m.status in ('finished', 'live')`,
      seasonId !== null ? sql`m.season_id = ${seasonId}` : sql`true`,
      filters.club ? sql`(m.home_team_id = (select id from teams where slug = ${filters.club}) or m.away_team_id = (select id from teams where slug = ${filters.club}))` : sql`true`,
      filters.against ? sql`(m.home_team_id = (select id from teams where slug = ${filters.against}) or m.away_team_id = (select id from teams where slug = ${filters.against}))` : sql`true`,
    ],
    sql` and `,
  );
  const goalFilter = sql.join(
    [
      filters.club ? sql`for_slug = ${filters.club}` : sql`true`,
      filters.against ? sql`against_slug = ${filters.against}` : sql`true`,
      filters.type ? sql`type = ${filters.type}` : sql`true`,
      filters.scorer ? sql`translate(lower(scorer_name), ${FOLD_FROM}, ${FOLD_TO}) like '%' || translate(lower(${filters.scorer}), ${FOLD_FROM}, ${FOLD_TO}) || '%'` : sql`true`,
    ],
    sql` and `,
  );
  // Running score per match: only trusted when the events cover every goal and all have minutes.
  const goals = sql`
    with g as (
      select e.id, e.match_id, e.type, e.minute, e.added_time, e.player_id, e.assist_player_id,
             coalesce(p.name, e.player_name_raw, 'Unknown') scorer_name, p.slug scorer_slug,
             s.label season, m.match_date, m.kickoff_at, m.home_score, m.away_score,
             h.slug h_slug, coalesce(h.short_name, h.name) h_short, a.slug a_slug, coalesce(a.short_name, a.name) a_short,
             (case when e.type = 'own_goal' then e.team_id <> m.home_team_id else e.team_id = m.home_team_id end) for_home
      from match_events e
      join matches m on m.id = e.match_id
      join seasons s on s.id = m.season_id
      join teams h on h.id = m.home_team_id
      join teams a on a.id = m.away_team_id
      left join players p on p.id = e.player_id
      where e.type in ('goal', 'penalty_goal', 'own_goal') and ${matchScope}
    ), w as (
      select g.*,
             case when for_home then h_slug else a_slug end for_slug,
             case when for_home then a_slug else h_slug end against_slug,
             count(*) over (partition by match_id) n,
             count(minute) over (partition by match_id) n_min,
             count(*) filter (where for_home) over running hc,
             count(*) filter (where not for_home) over running ac
      from g
      window running as (partition by match_id order by minute nulls last, added_time nulls first, id rows unbounded preceding)
    ), f as (select * from w where ${goalFilter})`;

  const order =
    sort === "oldest"
      ? sql`match_date, kickoff_at nulls last, match_id, minute nulls last, added_time nulls first, id`
      : sort === "latest"
        ? sql`minute desc nulls last, added_time desc nulls last, match_date desc, id`
        : sql`match_date desc, kickoff_at desc nulls last, match_id, minute nulls last, added_time nulls first, id`;

  const [list, summary, scored] = await Promise.all([
    db().execute<{
      id: number; season: string; date: string; h_slug: string; h_short: string; a_slug: string; a_short: string; home_score: number; away_score: number;
      for_home: boolean; type: GoalType; scorer_slug: string | null; scorer_name: string; as_slug: string | null; as_name: string | null;
      minute: number | null; added_time: number | null; hc: number; ac: number; complete: boolean;
    }>(sql`${goals}
      select f.id::int id, f.season, f.match_date::text date, f.h_slug, f.h_short, f.a_slug, f.a_short, f.home_score, f.away_score,
             f.for_home, f.type, f.scorer_slug, f.scorer_name, ap.slug as_slug, ap.name as_name, f.minute, f.added_time,
             f.hc::int hc, f.ac::int ac, (f.n = f.home_score + f.away_score and f.n_min = f.n) complete
      from f left join players ap on ap.id = f.assist_player_id
      order by ${order}
      limit ${GOALS_PAGE_SIZE} offset ${(page - 1) * GOALS_PAGE_SIZE}`),
    db().execute<{ goals: number; penalties: number; own_goals: number; with_assist: number; with_minute: number; p1: number; p2: number; p3: number; p4: number; p5: number; p6: number }>(sql`${goals}
      select count(*)::int goals,
             count(*) filter (where type = 'penalty_goal')::int penalties,
             count(*) filter (where type = 'own_goal')::int own_goals,
             count(assist_player_id)::int with_assist,
             count(minute)::int with_minute,
             count(*) filter (where minute between 1 and 15)::int p1,
             count(*) filter (where minute between 16 and 30)::int p2,
             count(*) filter (where minute between 31 and 45)::int p3,
             count(*) filter (where minute between 46 and 60)::int p4,
             count(*) filter (where minute between 61 and 75)::int p5,
             count(*) filter (where minute >= 76)::int p6
      from f`),
    filters.type || filters.scorer
      ? null
      : db().execute<{ scored: number | null }>(sql`
          select sum(${
            filters.club
              ? sql`case when m.home_team_id = (select id from teams where slug = ${filters.club}) then m.home_score else m.away_score end`
              : filters.against
                ? sql`case when m.home_team_id = (select id from teams where slug = ${filters.against}) then m.away_score else m.home_score end`
                : sql`m.home_score + m.away_score`
          })::int scored
          from matches m where ${matchScope}`),
  ]);

  const s = summary.rows[0]!;
  return {
    page,
    pageSize: GOALS_PAGE_SIZE,
    total: s.goals,
    summary: {
      goals: s.goals,
      penalties: s.penalties,
      ownGoals: s.own_goals,
      withAssist: s.with_assist,
      withMinute: s.with_minute,
      byPeriod: [s.p1, s.p2, s.p3, s.p4, s.p5, s.p6],
      scored: scored ? (scored.rows[0]?.scored ?? 0) : null,
    },
    rows: list.rows.map((x) => {
      const scoreAfter = x.complete ? { home: x.hc, away: x.ac } : null;
      let moment: GoalRow["moment"] = null;
      if (scoreAfter) {
        const [mine, theirs, finalMine, finalTheirs] = x.for_home
          ? [scoreAfter.home, scoreAfter.away, x.home_score, x.away_score]
          : [scoreAfter.away, scoreAfter.home, x.away_score, x.home_score];
        if (finalMine > finalTheirs && mine === finalTheirs + 1) moment = "winner";
        else if (mine === theirs) moment = "equaliser";
      }
      return {
        id: x.id,
        season: x.season,
        date: x.date,
        home: { slug: x.h_slug, shortName: x.h_short },
        away: { slug: x.a_slug, shortName: x.a_short },
        homeScore: x.home_score,
        awayScore: x.away_score,
        side: x.for_home ? "home" : "away",
        type: x.type,
        scorer: { slug: x.scorer_slug, name: x.scorer_name },
        assist: x.as_slug && x.as_name ? { slug: x.as_slug, name: x.as_name } : null,
        minute: x.minute,
        addedTime: x.added_time,
        scoreAfter,
        moment,
      };
    }),
  };
}

// ---------- Matches across seasons ----------

export type MatchSort = "newest" | "oldest" | "goals" | "margin";
/** With a club: win / draw / loss from its side. Without: home win / draw / away win. */
export type MatchResult = "win" | "draw" | "loss" | "home" | "away";

export interface MatchFilters {
  season?: string;
  /** Matches this club played. */
  club?: string;
  /** Matches against (or, without club, involving) this club. */
  opponent?: string;
  result?: MatchResult;
  sort?: MatchSort;
  page?: number;
}

export interface MatchListRow {
  id: number;
  season: string;
  date: string;
  status: MatchRow["status"];
  home: { slug: string; shortName: string };
  away: { slug: string; shortName: string };
  homeScore: number;
  awayScore: number;
  homeHalfTime: number | null;
  awayHalfTime: number | null;
  /** Scorers per side in minute order, e.g. "Salah 26', 67' pen". */
  scorers: { home: string[]; away: string[] };
  /** Goals not covered by the scorer lists. */
  unknownGoals: number;
}

export interface MatchListSummary {
  matches: number;
  homeWins: number;
  draws: number;
  awayWins: number;
  goals: number;
  goalless: number;
  /** From the club's side, when filtering by club. */
  club: { won: number; drawn: number; lost: number; goalsFor: number; goalsAgainst: number } | null;
}

export interface MatchList {
  rows: MatchListRow[];
  page: number;
  pageSize: number;
  summary: MatchListSummary;
  club: { slug: string; name: string } | null;
  opponent: { slug: string; name: string } | null;
}

const MATCHES_PAGE_SIZE = 50;

/** "Kevin De Bruyne" → "De Bruyne"; single names stay whole. */
export function lastName(name: string) {
  const parts = name.split(" ");
  if (parts.length < 2) return name;
  const particles = new Set(["de", "da", "van", "von", "der", "di", "le", "la", "dos", "del"]);
  let i = parts.length - 1;
  while (i > 1 && particles.has(parts[i - 1]!.toLowerCase())) i--;
  return parts.slice(i).join(" ");
}

/** Played Premier League matches, filtered and paged. null if the season or a club is unknown. */
export async function getMatchList(filters: MatchFilters): Promise<MatchList | null> {
  "use cache";
  let seasonId: number | null = null;
  if (filters.season) {
    const s = await getSeason(filters.season);
    if (!s) return null;
    seasonId = s.id;
    lifetime(s.status);
  } else cacheLife("minutes");

  const slugs = [filters.club, filters.opponent].filter((x): x is string => !!x);
  const found = slugs.length
    ? (await db().execute<{ id: number; slug: string; name: string }>(sql`select id, slug, name from teams where slug in (${sql.join(slugs.map((s) => sql`${s}`), sql`, `)})`)).rows
    : [];
  const club = filters.club ? found.find((t) => t.slug === filters.club) : undefined;
  const opponent = filters.opponent ? found.find((t) => t.slug === filters.opponent) : undefined;
  if ((filters.club && !club) || (filters.opponent && !opponent)) return null;

  const page = Math.max(1, Math.floor(filters.page ?? 1));
  const gf = club ? sql`(case when m.home_team_id = ${club.id} then m.home_score else m.away_score end)` : sql`m.home_score`;
  const ga = club ? sql`(case when m.home_team_id = ${club.id} then m.away_score else m.home_score end)` : sql`m.away_score`;
  const result = (() => {
    switch (filters.result) {
      case "win":
      case "home":
        return sql`${gf} > ${ga}`;
      case "loss":
      case "away":
        return sql`${gf} < ${ga}`;
      case "draw":
        return sql`m.home_score = m.away_score`;
      default:
        return sql`true`;
    }
  })();
  const where = sql.join(
    [
      sql`m.status in ('finished', 'live')`,
      seasonId !== null ? sql`m.season_id = ${seasonId}` : sql`true`,
      club ? sql`${club.id} in (m.home_team_id, m.away_team_id)` : sql`true`,
      opponent ? sql`${opponent.id} in (m.home_team_id, m.away_team_id)` : sql`true`,
      result,
    ],
    sql` and `,
  );
  const order = {
    newest: sql`m.match_date desc, m.kickoff_at desc nulls last, h.name`,
    oldest: sql`m.match_date, m.kickoff_at nulls last, h.name`,
    goals: sql`m.home_score + m.away_score desc, m.match_date desc, h.name`,
    margin: sql`abs(m.home_score - m.away_score) desc, m.home_score + m.away_score desc, m.match_date desc, h.name`,
  }[filters.sort ?? "newest"];

  const [list, summary] = await Promise.all([
    db().execute<{ id: number; label: string; date: string; status: MatchRow["status"]; h_slug: string; h_short: string; a_slug: string; a_short: string; hs: number; as: number; hht: number | null; aht: number | null }>(sql`
      select m.id, s.label, m.match_date::text date, m.status, h.slug h_slug, coalesce(h.short_name, h.name) h_short, a.slug a_slug, coalesce(a.short_name, a.name) a_short,
             m.home_score hs, m.away_score "as", m.home_half_time_score hht, m.away_half_time_score aht
      from matches m join seasons s on s.id = m.season_id join teams h on h.id = m.home_team_id join teams a on a.id = m.away_team_id
      where ${where}
      order by ${order}
      limit ${MATCHES_PAGE_SIZE} offset ${(page - 1) * MATCHES_PAGE_SIZE}`),
    db().execute<{ matches: number; home_wins: number; draws: number; away_wins: number; goals: number | null; goalless: number; won: number; lost: number; gf: number | null; ga: number | null }>(sql`
      select count(*)::int matches,
             count(*) filter (where m.home_score > m.away_score)::int home_wins,
             count(*) filter (where m.home_score = m.away_score)::int draws,
             count(*) filter (where m.home_score < m.away_score)::int away_wins,
             sum(m.home_score + m.away_score)::int goals,
             count(*) filter (where m.home_score + m.away_score = 0)::int goalless,
             count(*) filter (where ${gf} > ${ga})::int won,
             count(*) filter (where ${gf} < ${ga})::int lost,
             sum(${gf})::int gf, sum(${ga})::int ga
      from matches m join teams h on h.id = m.home_team_id
      where ${where}`),
  ]);

  const ids = list.rows.map((r) => r.id);
  const events = ids.length
    ? await db().execute<{ match_id: number; for_home: boolean; type: GoalType; minute: number | null; added: number | null; name: string }>(sql`
        select e.match_id, (case when e.type = 'own_goal' then e.team_id <> m.home_team_id else e.team_id = m.home_team_id end) for_home,
               e.type, e.minute, e.added_time added, coalesce(p.name, e.player_name_raw, 'Unknown') "name"
        from match_events e join matches m on m.id = e.match_id left join players p on p.id = e.player_id
        where e.match_id in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)}) and e.type in ('goal', 'penalty_goal', 'own_goal')
        order by e.minute nulls last, e.added_time nulls first, e.id`)
    : { rows: [] };

  const s = summary.rows[0]!;
  return {
    page,
    pageSize: MATCHES_PAGE_SIZE,
    club: club ? { slug: club.slug, name: club.name } : null,
    opponent: opponent ? { slug: opponent.slug, name: opponent.name } : null,
    summary: {
      matches: s.matches,
      homeWins: s.home_wins,
      draws: s.draws,
      awayWins: s.away_wins,
      goals: s.goals ?? 0,
      goalless: s.goalless,
      club: club ? { won: s.won, drawn: s.draws, lost: s.lost, goalsFor: s.gf ?? 0, goalsAgainst: s.ga ?? 0 } : null,
    },
    rows: list.rows.map((r) => {
      // One entry per scorer and kind: "Salah 26', 67' pen", "Terry og 12'".
      const side = (home: boolean) => {
        const by = new Map<string, string[]>();
        for (const e of events.rows) {
          if (e.match_id !== r.id || e.for_home !== home) continue;
          const key = `${lastName(e.name)}${e.type === "own_goal" ? " (og)" : ""}`;
          const min = e.minute === null ? "" : `${e.minute}${e.added ? `+${e.added}` : ""}'${e.type === "penalty_goal" ? " pen" : ""}`;
          by.set(key, [...(by.get(key) ?? []), min]);
        }
        return [...by].map(([who, mins]) => [who, mins.filter(Boolean).join(", ")].filter(Boolean).join(" "));
      };
      const known = events.rows.filter((e) => e.match_id === r.id).length;
      return {
        id: r.id,
        season: r.label,
        date: r.date,
        status: r.status,
        home: { slug: r.h_slug, shortName: r.h_short },
        away: { slug: r.a_slug, shortName: r.a_short },
        homeScore: r.hs,
        awayScore: r.as,
        homeHalfTime: r.hht,
        awayHalfTime: r.aht,
        scorers: { home: side(true), away: side(false) },
        unknownGoals: Math.max(0, r.hs + r.as - known),
      };
    }),
  };
}
