import { describe, expect, it } from "vitest";
import { interpretApps, parseAppsValue, parseSquadStats, type SquadStatRow } from "./wikipedia-stats.ts";

describe("parseAppsValue", () => {
  it.each([
    ["30(1)", { a: 30, b: 1 }],
    ["31 (1)", { a: 31, b: 1 }],
    ["20+1", { a: 20, b: 1 }],
    ["{{0}}5 {{0}}(0)", { a: 5, b: 0 }],
    ["{{sort|31.5|30(2)}}", { a: 30, b: 2 }],
    ["34", { a: 34, b: null }],
    ["–", { a: 0, b: null }],
    ["n/a", null],
  ])("%s", (cell, expected) => {
    expect(parseAppsValue(cell)).toEqual(expected);
  });
});

describe("parseSquadStats", () => {
  it("reads Efs templates, using the league's position in the start template", () => {
    const wt = `{{Efs start|[[FA Cup]]|[[FA Premier League]]}}
{{Efs player|no=2|name=[[Dan Petrescu]]|pos=DF|nat=ROU|5|0|34|3}}
{{Efs player|no=9|name={{sortname|Mark|Hughes|Mark Hughes (footballer)}}|pos=FW|nat=WAL|4|1|30+5|8}}`;
    const [t] = parseSquadStats(wt);
    expect(t?.format).toBe("template");
    expect(t?.rows).toEqual([
      { player: "Dan Petrescu", linked: true, a: 34, b: null, goals: 3 },
      { player: "Mark Hughes (footballer)", linked: true, a: 30, b: 5, goals: 8 },
    ]);
  });

  it("reads two-row-header tables, skipping League Cup and Total columns", () => {
    const players = Array.from({ length: 10 }, (_, i) => `|-\n|${i + 1}||DF||{{flagicon|ENG}} [[Player ${i}]]\n|3${i % 2}(1)||${i}||2||0||1||0||40||${i}`).join("\n");
    const wt = `{| class="wikitable"
|-
!rowspan="2"|No.
!rowspan="2"|Pos.
!rowspan="2"|Name
!colspan="2"|League Cup
!colspan="2"|[[1996–97 FA Premier League|FA Premier League]]
!colspan="2"|Total
|-
!Apps!!Goals!!Apps!!Goals!!Apps!!Goals
${players}
|}`.replace(/\|3(\d)\(1\)\|\|(\d)\|\|2\|\|0/g, "|2||0||3$1(1)||$2");
    const [t] = parseSquadStats(wt);
    expect(t?.format).toBe("table");
    expect(t?.rows[0]).toEqual({ player: "Player 0", linked: true, a: 30, b: 1, goals: 0 });
    expect(t?.rows).toHaveLength(10);
  });
});

describe("interpretApps", () => {
  const row = (a: number, b: number | null): SquadStatRow => ({ player: "x", linked: true, a, b, goals: 0 });
  it("recognises starts(subs) summing to 11 per match", () => {
    expect(interpretApps([row(400, 10), row(18, 30)], 38, 3)).toBe("starts+subs");
  });
  it("recognises totals with subs inside", () => {
    expect(interpretApps([row(410, 10), row(48, 30)], 38, 3)).toBe("total+subs");
  });
  it("tolerates a typo of up to 2 starts, rejects more", () => {
    expect(interpretApps([row(420, 5)], 38, 3)).toBe("starts+subs");
    expect(interpretApps([row(382, 5)], 38, 3)).toBeNull();
  });
  it("checks plain totals against the possible range", () => {
    expect(interpretApps([row(500, null)], 38, 3)).toBe("total");
    expect(interpretApps([row(300, null)], 38, 3)).toBeNull();
  });
});
