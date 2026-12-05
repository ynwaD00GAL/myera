import { describe, expect, it } from "vitest";
import { trimEspnSchedule, isCompleteLineup, nameKey, parseClockMinute, parseEspnSchedule, parseEspnSummary, trimEspnSummary } from "./espn.ts";

const player = (id: number, over: Record<string, unknown> = {}) => ({
  starter: true,
  subbedIn: false,
  subbedOut: false,
  jersey: String(id),
  position: { abbreviation: "M" },
  athlete: { id: String(id), displayName: `Player ${id}` },
  plays: [],
  stats: [{ name: "totalGoals", value: 0 }],
  ...over,
});
const xi = (base: number) => Array.from({ length: 11 }, (_, i) => player(base + i));
const summary = (homeRoster: unknown[], awayRoster: unknown[]) =>
  JSON.stringify({
    header: {
      competitions: [
        {
          date: "2006-08-19T11:45Z",
          status: { type: { completed: true } },
          competitors: [
            { homeAway: "home", score: "1", team: { id: "1", displayName: "Home FC" } },
            { homeAway: "away", score: "0", team: { id: "2", displayName: "Away FC" } },
          ],
        },
      ],
    },
    rosters: [
      { homeAway: "home", team: { id: "1", displayName: "Home FC" }, roster: homeRoster },
      { homeAway: "away", team: { id: "2", displayName: "Away FC" }, roster: awayRoster },
    ],
    news: { articles: ["dropped by trim"] },
  });

describe("parseEspnSummary", () => {
  it("works out minutes from substitutions and red cards", () => {
    const home = xi(100);
    home[0] = player(100, { subbedOut: true, plays: [{ clock: { displayValue: "60'" }, substitution: true }] });
    home[1] = player(101, { plays: [{ clock: { displayValue: "70'" }, redCard: true }] });
    const sub = player(200, { starter: false, subbedIn: true, position: { abbreviation: "SUB" }, plays: [{ clock: { displayValue: "60'" }, substitution: true }], stats: [{ name: "totalGoals", value: 1 }] });
    const unused = player(201, { starter: false });
    const m = parseEspnSummary(trimEspnSummary(summary([...home, sub, unused], xi(300))))!;
    expect(m.home.score).toBe(1);
    expect(m.home.players).toHaveLength(12); // the unused substitute is left out
    expect(m.home.players[0]).toMatchObject({ started: true, subOffMinute: 60, minutesPlayed: 60 });
    expect(m.home.players[1]).toMatchObject({ minutesPlayed: 70 });
    expect(m.home.players.at(-1)).toMatchObject({ started: false, subOnMinute: 60, minutesPlayed: 30, goals: 1, position: null });
    expect(isCompleteLineup(m)).toBe(true);
  });

  it("flags lineups without 11 starters", () => {
    const m = parseEspnSummary(summary(xi(100).slice(0, 10), xi(300)))!;
    expect(isCompleteLineup(m)).toBe(false);
  });

  it("trims to the fields it reads", () => {
    expect(trimEspnSummary(summary(xi(1), xi(20)))).not.toContain("dropped by trim");
  });
});

describe("helpers", () => {
  it("parses clock minutes", () => {
    expect(parseClockMinute("75'")).toBe(75);
    expect(parseClockMinute("90'+3'")).toBe(90);
    expect(parseClockMinute(undefined)).toBeNull();
  });
  it("builds name keys", () => {
    expect(nameKey("Ole Gunnar Solskjær")).toBe("ole gunnar solskjaer");
    expect(nameKey("Mark González (Chilean footballer)")).toBe("mark gonzalez");
    expect(nameKey("N'Golo Kanté")).toBe("n golo kante");
    expect(nameKey("ØDEGAARD")).toBe("odegaard");
    expect(nameKey("Hermann Hreiðarsson")).toBe("hermann hreidarsson");
  });
  it("reads schedules", () => {
    const body = JSON.stringify({
      team: { id: "364", displayName: "Liverpool" },
      events: [
        {
          id: "199462",
          date: "2007-05-13T14:00Z",
          competitions: [
            {
              status: { type: { completed: true } },
              competitors: [
                { homeAway: "home", team: { id: "364", displayName: "Liverpool" }, score: { value: 2 } },
                { homeAway: "away", team: { id: "372", displayName: "Charlton Athletic" }, score: { value: 2 } },
              ],
            },
          ],
        },
      ],
    });
    expect(parseEspnSchedule(trimEspnSchedule(body))).toEqual(parseEspnSchedule(body));
    expect(parseEspnSchedule(body)).toEqual({
      team: { id: "364", name: "Liverpool" },
      events: [
        { id: "199462", date: "2007-05-13T14:00Z", completed: true, home: { id: "364", name: "Liverpool", score: 2 }, away: { id: "372", name: "Charlton Athletic", score: 2 } },
      ],
    });
  });
});
