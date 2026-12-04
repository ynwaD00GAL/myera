import { describe, expect, it } from "vitest";
import type { FdMatch } from "@myera/sources";
import { planNextPoll, toMatchValues } from "./sync-current.ts";

const team = (id: number) => ({ id, name: `T${id}`, shortName: `T${id}`, tla: "T" });
const match = (over: Partial<FdMatch>): FdMatch => ({
  id: 1,
  utcDate: "2026-11-28T15:00:00Z",
  status: "FINISHED",
  matchday: 13,
  lastUpdated: "",
  homeTeam: team(1),
  awayTeam: team(2),
  score: { fullTime: { home: 2, away: 1 }, halfTime: { home: 1, away: 0 } },
  referees: [{ name: "A Ref", type: "REFEREE" }],
  season: { startDate: "2026-08-21", endDate: "2027-05-30", currentMatchday: 13 },
  ...over,
});

describe("toMatchValues", () => {
  const now = new Date("2026-12-04T12:00:00Z");
  it("freezes finished matches older than 3 days", () => {
    const v = toMatchValues(match({}), now);
    expect(v).toMatchObject({ status: "finished", homeScore: 2, awayScore: 1, referee: "A Ref", matchDate: "2026-11-28" });
    expect(v.frozenAt).toEqual(now);
    expect(toMatchValues(match({ utcDate: "2026-12-03T20:00:00Z" }), now).frozenAt).toBeNull();
  });
  it("live matches keep their running score; scheduled ones have none", () => {
    expect(toMatchValues(match({ status: "IN_PLAY" }), now)).toMatchObject({ status: "live", homeScore: 2, frozenAt: null });
    expect(toMatchValues(match({ status: "TIMED", score: { fullTime: { home: null, away: null }, halfTime: { home: null, away: null } } }), now))
      .toMatchObject({ status: "scheduled", homeScore: null, awayHalfTimeScore: null });
  });
  it("never marks a match finished without a score", () => {
    expect(toMatchValues(match({ score: { fullTime: { home: null, away: null }, halfTime: { home: null, away: null } } }), now).status).toBe("scheduled");
  });
});

describe("planNextPoll", () => {
  const now = new Date("2026-12-05T12:00:00Z");
  it("polls every 2 minutes while matches are on", () => {
    expect(planNextPoll(now, true, null)).toEqual({ at: new Date("2026-12-05T12:02:00Z"), mode: "live" });
  });
  it("wakes 5 minutes before a kick-off within 6 hours", () => {
    expect(planNextPoll(now, false, new Date("2026-12-05T15:00:00Z"))).toEqual({ at: new Date("2026-12-05T14:55:00Z"), mode: "live" });
  });
  it("otherwise does a full sync every 6 hours", () => {
    expect(planNextPoll(now, false, new Date("2026-12-07T20:00:00Z"))).toEqual({ at: new Date("2026-12-05T18:00:00Z"), mode: "full" });
    expect(planNextPoll(now, false, null).mode).toBe("full");
  });
});
