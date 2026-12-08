/**
 * A tiny made-up league for tests: four clubs, two finished seasons and a current one.
 * Results are chosen so the tables are easy to check by hand:
 *
 *   2000-01  Reds 13 pts (15-2), Blues 10 (8-9), White Town 5 (5-9), Greens 5 (5-13)   scorers full
 *   2001-02  Blues 9, Reds 4, Ambers 2, White Town 1 (Greens down, Ambers up)           scorers partial
 *   2002-03  current: two results, two fixtures
 *
 * Used by the vitest data tests (PGlite) and by the CI page check (a real Postgres).
 */
import {
  appearances,
  competitions,
  matchEvents,
  matches,
  players,
  playerTeamSeasonStats,
  seasonCoverage,
  seasons,
  teams,
  teamSeasons,
  teamSeasonStats,
  type Db,
} from "@myera/db";
import { computeTable } from "@myera/stats";

type Score = [home: string, hs: number | null, as: number | null, away: string, date: string];

const RESULTS: Record<string, Score[]> = {
  "2000-01": [
    ["reds", 3, 0, "blues", "2000-08-19"],
    ["whites", 1, 1, "greens", "2000-08-19"],
    ["blues", 2, 1, "whites", "2000-09-02"],
    ["greens", 0, 2, "reds", "2000-09-02"],
    ["reds", 1, 1, "whites", "2000-10-14"],
    ["greens", 2, 2, "blues", "2000-10-14"],
    ["blues", 1, 0, "reds", "2001-01-13"],
    ["greens", 1, 0, "whites", "2001-01-13"],
    ["whites", 0, 4, "reds", "2001-03-03"],
    ["blues", 3, 1, "greens", "2001-03-03"],
    ["whites", 2, 0, "blues", "2001-05-12"],
    ["reds", 5, 0, "greens", "2001-05-12"],
  ],
  "2001-02": [
    ["reds", 1, 2, "blues", "2001-08-18"],
    ["whites", 0, 0, "ambers", "2001-08-18"],
    ["blues", 3, 0, "whites", "2001-11-03"],
    ["ambers", 1, 1, "reds", "2001-11-03"],
    ["reds", 2, 0, "whites", "2002-03-16"],
    ["ambers", 0, 1, "blues", "2002-03-16"],
  ],
  "2002-03": [
    ["reds", 2, 1, "whites", "2002-08-17"],
    ["blues", 0, 0, "ambers", "2002-08-17"],
    ["reds", null, null, "blues", "2002-09-14"],
    ["whites", null, null, "ambers", "2002-09-14"],
  ],
};

const TEAMS = [
  { key: "reds", slug: "reds-fc", name: "Reds FC", shortName: "Reds" },
  { key: "blues", slug: "blue-rovers", name: "Blue Rovers", shortName: "Blues" },
  { key: "whites", slug: "white-town", name: "White Town", shortName: null },
  { key: "greens", slug: "green-athletic", name: "Green Athletic", shortName: "Greens" },
  { key: "ambers", slug: "amber-city", name: "Amber City", shortName: "Ambers" },
];

const PLAYERS = [
  { key: "striker", slug: "sam-striker", name: "Sam Striker" },
  { key: "ana", slug: "ana-assist", name: "Ana Assist" },
  { key: "keeper", slug: "gil-keeper", name: "Gil Keeper" },
  { key: "sub", slug: "cal-sub", name: "Cal Sub" },
  { key: "back", slug: "bo-back", name: "Bo Back" },
  { key: "zoe", slug: "zoe-zivkovic", name: "Zoë Živković" },
];

export async function seedFixture(db: Db) {
  const [pl] = await db.insert(competitions).values({ code: "PL", name: "Premier League", country: "England" }).returning({ id: competitions.id });
  const teamRows = await db
    .insert(teams)
    .values(TEAMS.map((t) => ({ slug: t.slug, name: t.name, shortName: t.shortName })))
    .returning({ id: teams.id, slug: teams.slug });
  const team: Record<string, number> = Object.fromEntries(teamRows.map((t) => [TEAMS.find((x) => x.slug === t.slug)!.key, t.id]));
  const playerRows = await db
    .insert(players)
    .values(PLAYERS.map((p) => ({ slug: p.slug, name: p.name })))
    .returning({ id: players.id, slug: players.slug });
  const player: Record<string, number> = Object.fromEntries(playerRows.map((p) => [PLAYERS.find((x) => x.slug === p.slug)!.key, p.id]));
  const keyOf = (id: number) => Object.entries(team).find(([, v]) => v === id)![0];

  const season: Record<string, number> = {};
  const match: Record<string, number> = {};
  for (const [label, results] of Object.entries(RESULTS)) {
    const status = label === "2002-03" ? "current" : "finished";
    const [s] = await db
      .insert(seasons)
      .values({ competitionId: pl!.id, startYear: Number(label.slice(0, 4)), label, status })
      .returning({ id: seasons.id });
    season[label] = s!.id;
    const clubs = [...new Set(results.flatMap(([h, , , a]) => [h, a]))];
    await db.insert(teamSeasons).values(clubs.map((c) => ({ seasonId: s!.id, teamId: team[c]! })));
    const rows = await db
      .insert(matches)
      .values(
        results.map(([h, hs, as, a, date], i) => ({
          seasonId: s!.id,
          matchday: Math.floor(i / 2) + 1,
          matchDate: date,
          kickoffAt: new Date(`${date}T15:00:00Z`),
          homeTeamId: team[h]!,
          awayTeamId: team[a]!,
          status: hs === null ? ("scheduled" as const) : ("finished" as const),
          homeScore: hs,
          awayScore: as,
          venue: h === "reds" ? "Red Park" : null,
        })),
      )
      .returning({ id: matches.id, home: matches.homeTeamId, away: matches.awayTeamId });
    for (const r of rows) match[`${label}:${keyOf(r.home)}-${keyOf(r.away)}`] = r.id;

    const table = computeTable(
      results.filter(([, hs]) => hs !== null).map(([h, hs, as, a]) => ({ home: team[h]!, away: team[a]!, score: [hs!, as!] as const })),
      { teams: clubs.map((c) => team[c]!) },
    );
    // drizzle skips keys that aren't columns (team, goalDifference).
    await db.insert(teamSeasonStats).values(table.map((r) => ({ ...r, seasonId: s!.id, teamId: r.team })));
  }

  await db.insert(seasonCoverage).values([
    { seasonId: season["2000-01"]!, results: "full", scorers: "full", playerStats: "full", assists: "full", lineups: "partial" },
    { seasonId: season["2001-02"]!, results: "full", scorers: "partial", playerStats: "partial" },
    { seasonId: season["2002-03"]!, results: "partial" },
  ]);

  // Season totals.
  type V = { apps?: number; starts?: number; goals?: number; pens?: number; assists?: number; minutes?: number; yellow?: number; red?: number };
  const stat = (label: string, club: string, who: string, v: V) => ({
    seasonId: season[label]!,
    teamId: team[club]!,
    playerId: player[who]!,
    appearances: v.apps ?? null,
    starts: v.starts ?? null,
    subAppearances: v.apps !== undefined && v.starts !== undefined ? v.apps - v.starts : null,
    minutesPlayed: v.minutes ?? null,
    goals: v.goals ?? null,
    penaltyGoals: v.pens ?? null,
    assists: v.assists ?? null,
    yellowCards: v.yellow ?? null,
    redCards: v.red ?? null,
    source: "wikipedia" as const,
  });
  await db.insert(playerTeamSeasonStats).values([
    stat("2000-01", "reds", "striker", { apps: 6, starts: 6, goals: 7, pens: 1, assists: 1, minutes: 540, yellow: 0, red: 0 }),
    stat("2000-01", "reds", "ana", { apps: 6, starts: 5, goals: 2, assists: 4, minutes: 470, yellow: 1, red: 0 }),
    stat("2000-01", "reds", "keeper", { apps: 6, starts: 6, goals: 0, minutes: 540 }),
    stat("2000-01", "reds", "sub", { apps: 3, starts: 0, goals: 1, minutes: 40 }),
    stat("2000-01", "blues", "zoe", { apps: 6, starts: 6, goals: 3, minutes: 520 }),
    stat("2000-01", "blues", "back", { apps: 5, starts: 5, goals: 0, minutes: 435, yellow: 1, red: 1 }),
    stat("2001-02", "reds", "striker", { apps: 3, goals: 2 }),
    stat("2001-02", "ambers", "zoe", { apps: 3, goals: 1 }),
    stat("2001-02", "blues", "back", { apps: 3, goals: 1 }),
  ]);

  // Reds 3-0 Blues (2000-01): every goal, an assist, lineups with a substitution and a sending-off.
  const m1 = match["2000-01:reds-blues"]!;
  await db.insert(matchEvents).values([
    { matchId: m1, type: "goal", teamId: team.reds!, playerId: player.striker!, assistPlayerId: player.ana!, minute: 10, source: "wikipedia" },
    { matchId: m1, type: "yellow_card", teamId: team.blues!, playerId: player.back!, playerNameRaw: "Bo Back", minute: 30, source: "espn" },
    { matchId: m1, type: "penalty_goal", teamId: team.reds!, playerId: player.striker!, minute: 45, addedTime: 2, source: "wikipedia" },
    { matchId: m1, type: "own_goal", teamId: team.blues!, playerId: player.back!, minute: 70, source: "wikipedia" },
    { matchId: m1, type: "second_yellow", teamId: team.blues!, playerId: player.back!, playerNameRaw: "Bo Back", minute: 75, source: "espn" },
  ]);
  type A = { started: boolean; pos?: string; shirt?: number; mins: number; on?: number; off?: number; assists?: number };
  const app = (who: string, club: string, v: A) => ({
    matchId: m1,
    playerId: player[who]!,
    teamId: team[club]!,
    started: v.started,
    position: v.pos ?? null,
    shirtNumber: v.shirt ?? null,
    minutesPlayed: v.mins,
    subOnMinute: v.on ?? null,
    subOffMinute: v.off ?? null,
    assists: v.assists ?? 0,
    source: "espn" as const,
  });
  await db.insert(appearances).values([
    app("striker", "reds", { started: true, pos: "F", shirt: 9, mins: 90 }),
    app("ana", "reds", { started: true, pos: "M", shirt: 8, mins: 80, off: 80, assists: 1 }),
    app("keeper", "reds", { started: true, pos: "G", shirt: 1, mins: 90 }),
    app("sub", "reds", { started: false, shirt: 14, mins: 10, on: 80 }),
    app("back", "blues", { started: true, pos: "D", shirt: 5, mins: 75 }),
    app("zoe", "blues", { started: true, pos: "F", shirt: 10, mins: 90 }),
  ]);

  // Reds 5-0 Greens: only two of the five scorers are known (a brace for Striker).
  const m2 = match["2000-01:reds-greens"]!;
  await db.insert(matchEvents).values([
    { matchId: m2, type: "goal", teamId: team.reds!, playerId: player.striker!, minute: 5, source: "wikipedia" },
    { matchId: m2, type: "goal", teamId: team.reds!, playerId: player.striker!, minute: 88, source: "wikipedia" },
  ]);

  // White Town 1-1 Greens: both scorers known only by the source's name (no player row).
  const m3 = match["2000-01:whites-greens"]!;
  await db.insert(matchEvents).values([
    { matchId: m3, type: "goal", teamId: team.greens!, playerNameRaw: "Gus Green", minute: 20, source: "wikipedia" },
    { matchId: m3, type: "goal", teamId: team.whites!, playerNameRaw: "Walt White", minute: 60, source: "wikipedia" },
  ]);

  return { team, player, season, match };
}
