import { describe, expect, it } from "vitest";
import type { EspnGoal, EspnLineupPlayer, EspnSide } from "@myera/sources";
import { pairAssists, soleAssist, type OurGoal } from "./match-details.ts";

const teams: Record<string, number> = { e1: 1, e2: 2 };
const players: Record<string, number> = { s1: 10, s2: 11, a1: 20, a2: 21 };
const teamOf = (id: string) => teams[id];
const playerOf = (id: string) => players[id];

const espnGoal = (scorer: string, assist: string | null, minute: number, team = "e1", name = "X Scorer"): EspnGoal => ({
  teamEspnId: team,
  type: "goal",
  scorer: { espnId: scorer, name },
  assist: assist ? { espnId: assist, name: "Maker" } : null,
  minute,
  addedTime: null,
});
const ours = (id: number, playerId: number | null, minute: number | null, teamId = 1, name: string | null = null): OurGoal => ({ id, type: "goal", teamId, playerId, name, minute });

describe("pairAssists", () => {
  it("pairs by team, scorer and nearest minute", () => {
    const m = pairAssists([espnGoal("s1", "a1", 30), espnGoal("s1", "a2", 70)], [ours(1, 10, 71), ours(2, 10, 29)], teamOf, playerOf);
    expect([...m]).toEqual([
      [2, "a1"],
      [1, "a2"],
    ]);
  });
  it("skips goals more than 2 minutes apart, other teams and unassisted goals", () => {
    expect(pairAssists([espnGoal("s1", "a1", 30)], [ours(1, 10, 35)], teamOf, playerOf).size).toBe(0);
    expect(pairAssists([espnGoal("s1", "a1", 30, "e2")], [ours(1, 10, 30)], teamOf, playerOf).size).toBe(0);
    expect(pairAssists([espnGoal("s1", null, 30)], [ours(1, 10, 30)], teamOf, playerOf).size).toBe(0);
  });
  it("falls back to the surname when the scorer isn't linked", () => {
    const m = pairAssists([espnGoal("unknown", "a1", 12, "e1", "Wayne Rooney")], [ours(1, null, 12, 1, "Rooney")], teamOf, playerOf);
    expect([...m]).toEqual([[1, "a1"]]);
  });
  it("matches goals with no minute on our side", () => {
    expect([...pairAssists([espnGoal("s1", "a1", 50)], [ours(1, 10, null)], teamOf, playerOf)]).toEqual([[1, "a1"]]);
  });
});

const player = (espnId: string, assists: number): EspnLineupPlayer => ({
  espnId,
  name: espnId,
  started: true,
  shirtNumber: null,
  position: null,
  subOnMinute: null,
  subOffMinute: null,
  minutesPlayed: 90,
  goals: 0,
  assists,
  yellowCards: 0,
  redCards: 0,
  cards: [],
});
const side = (...ps: EspnLineupPlayer[]): EspnSide => ({ team: { id: "e1", name: "Home" }, score: null, players: ps });

describe("soleAssist", () => {
  it("gives a single goal to the only player with one assist", () => {
    expect(soleAssist(side(player("a1", 1), player("s1", 0)), [ours(5, 10, 40)], 1, playerOf)).toEqual({ goalId: 5, espnId: "a1" });
  });
  it("refuses when it is ambiguous", () => {
    expect(soleAssist(side(player("a1", 1)), [ours(5, 10, 40), ours(6, 10, 60)], 1, playerOf)).toBeNull();
    expect(soleAssist(side(player("a1", 1), player("a2", 1)), [ours(5, 10, 40)], 1, playerOf)).toBeNull();
    expect(soleAssist(side(player("a1", 2)), [ours(5, 10, 40)], 1, playerOf)).toBeNull();
    expect(soleAssist(side(player("s1", 1)), [ours(5, 10, 40)], 1, playerOf)).toBeNull();
  });
});
