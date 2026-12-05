import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  getClubOptions,
  getClubSeason,
  getClubSeasonLabels,
  getCurrentSeason,
  getEra,
  getMatch,
  getMatches,
  getPlayer,
  getSeason,
  getSeasons,
  getTable,
  getTopAssisters,
  getTopScorers,
  relegationPlaces,
  searchPlayers,
  type SeasonInfo,
} from "@/lib/data";
import { useFixtureDb } from "./pglite.ts";

let close: () => Promise<void>;
beforeAll(async () => {
  ({ close } = await useFixtureDb());
});
afterAll(() => close());

const season = async (label: string) => (await getSeason(label)) as SeasonInfo;

describe("seasons", () => {
  it("finds a season with its coverage", async () => {
    expect(await getSeason("2000-01")).toMatchObject({ label: "2000-01", startYear: 2000, status: "finished", scorers: "full", playerStats: "full", assists: "full" });
    expect(await getSeason("2001-02")).toMatchObject({ scorers: "partial", assists: "none" });
    expect(await getSeason("1999-00")).toBeNull();
    expect((await getCurrentSeason())?.label).toBe("2002-03");
  });

  it("lists every season newest first with champion (or leader) and top scorer", async () => {
    const all = await getSeasons();
    expect(all.map((s) => s.label)).toEqual(["2002-03", "2001-02", "2000-01"]);
    expect(all[2]).toEqual({ label: "2000-01", status: "finished", champion: { slug: "reds-fc", name: "Reds FC", points: 13 }, topScorer: { name: "Sam Striker", goals: 7 }, scorersComplete: true });
    expect(all[1]).toMatchObject({ champion: { slug: "blue-rovers", points: 9 }, topScorer: { name: "Sam Striker", goals: 2 }, scorersComplete: false });
    expect(all[0]).toMatchObject({ status: "current", champion: { slug: "reds-fc", points: 3 }, topScorer: null });
  });

  it("relegates four only in 1994-95", () => {
    expect(relegationPlaces(1994)).toBe(4);
    expect(relegationPlaces(2000)).toBe(3);
  });
});

describe("table and matches", () => {
  it("orders the table by points, then goal difference", async () => {
    const t = await getTable(await season("2000-01"));
    expect(t.map((r) => [r.position, r.slug, r.points])).toEqual([
      [1, "reds-fc", 13],
      [2, "blue-rovers", 10],
      [3, "white-town", 5],
      [4, "green-athletic", 5],
    ]);
    expect(t[0]).toMatchObject({ shortName: "Reds", played: 6, won: 4, drawn: 1, lost: 1, goalsFor: 15, goalsAgainst: 2 });
    expect(t[2]!.shortName).toBe("White Town"); // no short name: the full name
  });

  it("lists a season's matches in kick-off order, or one club's", async () => {
    const s = await season("2000-01");
    const all = await getMatches(s);
    expect(all).toHaveLength(12);
    expect(all[0]).toMatchObject({ date: "2000-08-19", home: { slug: "reds-fc" }, away: { slug: "blue-rovers" }, homeScore: 3, awayScore: 0, status: "finished" });
    expect(all[0]!.kickoffAt?.toISOString()).toBe("2000-08-19T15:00:00.000Z");
    expect(await getMatches(s, "green-athletic")).toHaveLength(6);
    const current = await getMatches(await season("2002-03"));
    expect(current.filter((m) => m.status === "scheduled").map((m) => [m.homeScore, m.awayScore])).toEqual([
      [null, null],
      [null, null],
    ]);
  });
});

describe("scorers, assists and squads", () => {
  it("ranks scorers by goals, then fewer penalties, then name", async () => {
    expect((await getTopScorers(await season("2000-01"))).map((p) => [p.name, p.goals, p.penalties])).toEqual([
      ["Sam Striker", 7, 1],
      ["Zoë Živković", 3, 0],
      ["Ana Assist", 2, 0],
      ["Cal Sub", 1, 0],
    ]);
    const next = await getTopScorers(await season("2001-02"));
    expect(next.map((p) => p.name)).toEqual(["Sam Striker", "Bo Back", "Zoë Živković"]);
    expect(next[2]!.clubs).toEqual([{ slug: "amber-city", shortName: "Ambers" }]);
  });

  it("totals assists from match lineups", async () => {
    expect(await getTopAssisters(await season("2000-01"))).toEqual([{ slug: "ana-assist", name: "Ana Assist", clubs: [{ slug: "reds-fc", shortName: "Reds" }], assists: 1 }]);
    expect(await getTopAssisters(await season("2001-02"))).toEqual([]);
  });

  it("lists a club's squad by appearances, with minutes, assists and cards", async () => {
    const club = await getClubSeason(await season("2000-01"), "reds-fc");
    expect(club?.squad.map((p) => p.name)).toEqual(["Sam Striker", "Ana Assist", "Gil Keeper", "Cal Sub"]);
    expect(club?.squad[0]).toMatchObject({ appearances: 6, starts: 6, subAppearances: 0, minutes: 540, goals: 7, penaltyGoals: 1, assists: 1, yellowCards: 0, redCards: 0 });
    expect(club?.squad[3]).toMatchObject({ appearances: 3, starts: 0, subAppearances: 3 });
    expect(await getClubSeason(await season("2000-01"), "amber-city")).toBeNull(); // not in the league that season
  });

  it("knows each club's seasons", async () => {
    expect(await getClubSeasonLabels("reds-fc")).toEqual(["2002-03", "2001-02", "2000-01"]);
    expect(await getClubSeasonLabels("green-athletic")).toEqual(["2000-01"]);
    const options = await getClubOptions();
    expect(options.map((c) => c.name)).toEqual(["Amber City", "Blue Rovers", "Green Athletic", "Reds FC", "White Town"]);
    expect(options.find((c) => c.slug === "amber-city")?.seasons).toEqual(["2001-02", "2002-03"]);
  });
});

describe("your era", () => {
  it("covers every season from the start, with totals and extremes", async () => {
    const era = await getEra("reds-fc", "2000-01");
    expect(era?.seasons.map((s) => [s.label, s.row?.position, s.row?.points, s.clubs])).toEqual([
      ["2000-01", 1, 13, 4],
      ["2001-02", 2, 4, 4],
      ["2002-03", 1, 3, 4],
    ]);
    expect(era?.topScorers.map((p) => [p.name, p.value, p.seasons, p.first, p.last])).toEqual([
      ["Sam Striker", 9, 2, "2000-01", "2001-02"],
      ["Ana Assist", 2, 1, "2000-01", "2000-01"],
      ["Cal Sub", 1, 1, "2000-01", "2000-01"],
    ]);
    expect(era?.mostAppearances.map((p) => [p.name, p.value])).toEqual([
      ["Sam Striker", 9],
      ["Ana Assist", 6],
      ["Gil Keeper", 6],
      ["Cal Sub", 3],
    ]);
    expect(era?.biggestWins.map((m) => `${m.for}-${m.against} ${m.opponent.slug} ${m.date}`)).toEqual([
      "5-0 green-athletic 2001-05-12",
      "4-0 white-town 2001-03-03",
      "3-0 blue-rovers 2000-08-19",
      "2-0 white-town 2002-03-16",
      "2-0 green-athletic 2000-09-02",
    ]);
    expect(era?.worstDefeats.map((m) => `${m.for}-${m.against} ${m.home ? "home" : "away"} ${m.date}`)).toEqual(["0-1 away 2001-01-13", "1-2 home 2001-08-18"]);
    expect(era).toMatchObject({ scorersPartial: true, appearancesPartial: true });
  });

  it("shows seasons outside the league as gaps", async () => {
    const era = await getEra("green-athletic", "2000-01");
    expect(era?.seasons.map((s) => s.row?.position ?? null)).toEqual([4, null, null]);
    expect(era?.scorersPartial).toBe(false); // its only finished season has full scorers
  });

  it("returns null for an unknown club or season", async () => {
    expect(await getEra("nobody-fc", "2000-01")).toBeNull();
    expect(await getEra("reds-fc", "1980-81")).toBeNull();
  });
});

describe("players", () => {
  it("has a career by season and matches with two or more goals", async () => {
    const p = await getPlayer("sam-striker");
    expect(p?.seasons.map((s) => [s.label, s.club.shortName, s.goals, s.scorersComplete])).toEqual([
      ["2000-01", "Reds", 7, true],
      ["2001-02", "Reds", 2, false],
    ]);
    expect(p?.seasons[0]).toMatchObject({ minutes: 540, assists: 1, penaltyGoals: 1 });
    expect(p?.bigGames.map((g) => [g.date, g.opponent.slug, g.home, `${g.for}-${g.against}`, g.goals, g.minutes])).toEqual([
      ["2000-08-19", "blue-rovers", true, "3-0", 2, "10', 45' pen"],
      ["2001-05-12", "green-athletic", true, "5-0", 2, "5', 88'"],
    ]);
    expect(await getPlayer("nobody")).toBeNull();
  });

  it("searches names without caring about accents or case", async () => {
    for (const q of ["zivkovic", "ŽIVKOVIĆ", "zoe"]) {
      const hits = await searchPlayers(q);
      expect(hits.map((h) => h.slug)).toEqual(["zoe-zivkovic"]);
    }
    const [zoe] = await searchPlayers("zivkovic");
    expect(zoe).toMatchObject({ goals: 4, appearances: 9, first: "2000-01", last: "2001-02" });
    expect(zoe!.clubs.split(", ").sort()).toEqual(["Ambers", "Blues"]);
    expect((await searchPlayers(""))[0]?.slug).toBe("sam-striker"); // no query: top scorers
    expect(await searchPlayers("nobody")).toEqual([]);
  });
});

describe("match page", () => {
  it("has goals with assists, lineups with cards, and other meetings", async () => {
    const m = await getMatch("2000-01", "reds-fc", "blue-rovers");
    expect(m).toMatchObject({ homeScore: 3, awayScore: 0, venue: "Red Park", unknownGoals: { home: 0, away: 0 } });
    expect(m?.goals).toEqual([
      { side: "home", type: "goal", player: { slug: "sam-striker", name: "Sam Striker" }, assist: { slug: "ana-assist", name: "Ana Assist" }, minute: 10, addedTime: null },
      { side: "home", type: "penalty_goal", player: { slug: "sam-striker", name: "Sam Striker" }, assist: null, minute: 45, addedTime: 2 },
      { side: "home", type: "own_goal", player: { slug: "bo-back", name: "Bo Back" }, assist: null, minute: 70, addedTime: null }, // a Blues player, for Reds
    ]);
    // Starters first, goalkeeper → defenders → midfield → forwards, then substitutes.
    expect(m?.lineups?.home.map((p) => p.slug)).toEqual(["gil-keeper", "ana-assist", "sam-striker", "cal-sub"]);
    expect(m?.lineups?.home[1]).toMatchObject({ assists: 1, subOff: 80, minutes: 80 });
    expect(m?.lineups?.home[3]).toMatchObject({ started: false, subOn: 80, minutes: 10 });
    expect(m?.lineups?.away[0]).toMatchObject({
      slug: "bo-back",
      cards: [
        { type: "yellow_card", minute: 30, addedTime: null },
        { type: "second_yellow", minute: 75, addedTime: null },
      ],
    });
    expect(m?.meetings.map((x) => `${x.date} ${x.home.shortName} ${x.homeScore}-${x.awayScore} ${x.away.shortName}`)).toEqual([
      "2001-08-18 Reds 1-2 Blues",
      "2001-01-13 Blues 1-0 Reds",
    ]);
  });

  it("counts goals the scorer lists don't cover, and has no lineups without data", async () => {
    const m = await getMatch("2000-01", "reds-fc", "green-athletic");
    expect(m?.unknownGoals).toEqual({ home: 3, away: 0 });
    expect(m?.lineups).toBeNull();
  });

  it("shows a fixture of the current season with every past meeting", async () => {
    const m = await getMatch("2002-03", "reds-fc", "blue-rovers");
    expect(m).toMatchObject({ status: "scheduled", homeScore: null, goals: [], unknownGoals: { home: 0, away: 0 } });
    expect(m?.meetings).toHaveLength(3);
  });

  it("returns null for a match that didn't happen", async () => {
    expect(await getMatch("2000-01", "green-athletic", "amber-city")).toBeNull();
    expect(await getMatch("1999-00", "reds-fc", "blue-rovers")).toBeNull();
  });
});
