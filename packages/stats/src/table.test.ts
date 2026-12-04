import { describe, expect, it } from "vitest";
import { computeTable } from "./table.ts";

describe("computeTable", () => {
  it("scores wins, draws and losses with home/away splits", () => {
    const t = computeTable([
      { home: "A", away: "B", score: [2, 0] },
      { home: "B", away: "C", score: [1, 1] },
      { home: "C", away: "A", score: [0, 3] },
    ]);
    expect(t.map((r) => [r.team, r.points, r.position])).toEqual([
      ["A", 6, 1],
      ["B", 1, 2], // GD -2
      ["C", 1, 3], // GD -3
    ]);
    const a = t[0]!;
    expect(a).toMatchObject({ played: 2, won: 2, homeWon: 1, awayWon: 1, goalsFor: 5, goalsAgainst: 0, goalDifference: 5 });
  });

  it("ignores unplayed matches but still lists the teams", () => {
    const t = computeTable([{ home: "A", away: "B", score: null }]);
    expect(t).toHaveLength(2);
    expect(t.every((r) => r.played === 0 && r.points === 0)).toBe(true);
  });

  it("applies points deductions before ranking", () => {
    const t = computeTable(
      [
        { home: "A", away: "B", score: [1, 0] },
        { home: "B", away: "A", score: [1, 0] },
      ],
      { adjustments: new Map([["A", -3]]) },
    );
    expect(t.map((r) => [r.team, r.points])).toEqual([["B", 3], ["A", 0]]);
    expect(t[1]!.pointsAdjustment).toBe(-3);
  });

  it("ranks by goal difference, then goals scored, and shares fully tied positions", () => {
    const t = computeTable([
      { home: "A", away: "X", score: [3, 1] }, // A: GD +2, GF 3
      { home: "B", away: "Y", score: [2, 0] }, // B: GD +2, GF 2
      { home: "C", away: "Z", score: [2, 0] }, // C: same as B
    ]);
    expect(t.slice(0, 3).map((r) => [r.team, r.position])).toEqual([["A", 1], ["B", 2], ["C", 2]]);
  });

  it("includes teams with no results when listed explicitly", () => {
    expect(computeTable([], { teams: [1, 2] }).map((r) => r.team)).toEqual([1, 2]);
  });
});
