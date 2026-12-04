import { describe, expect, it } from "vitest";
import type { WikiGoal, WikiMatch } from "@myera/sources";
import { chooseSide, linkToLeagueMatch, type DbMatch } from "./backfill-scorers.ts";

const goal = (player: string, minute: number | null = 10): WikiGoal => ({ player, linked: true, minute, addedTime: null, penalty: false, ownGoal: false });
const LIV = 1;
const ARS = 2;
const db: DbMatch[] = [
  { id: 10, home: LIV, away: ARS, date: "1996-08-19", hs: 2, as: 0 },
  { id: 11, home: ARS, away: LIV, date: "1997-03-24", hs: 1, as: 2 },
];
const wm = (over: Partial<WikiMatch>): WikiMatch => ({
  layout: "footballbox", opponent: "Arsenal F.C.", date: null, clubIsHome: null, score: [0, 0],
  scoreOrder: "home-away", clubScorers: [], oppScorers: null, ...over,
});

describe("linkToLeagueMatch", () => {
  it("links by date and orientation when the score agrees", () => {
    expect(linkToLeagueMatch(wm({ date: "1997-03-24", clubIsHome: false, score: [1, 2] }), LIV, ARS, db)?.match.id).toBe(11);
  });
  it("tolerates a date off by a few days", () => {
    expect(linkToLeagueMatch(wm({ date: "1996-08-20", clubIsHome: true, score: [2, 0] }), LIV, ARS, db)?.match.id).toBe(10);
  });
  it("rejects a cup tie (no league match near that date) or a different score", () => {
    expect(linkToLeagueMatch(wm({ date: "1997-01-05", clubIsHome: true, score: [2, 0] }), LIV, ARS, db)).toBeNull();
    expect(linkToLeagueMatch(wm({ date: "1996-08-19", clubIsHome: true, score: [3, 0] }), LIV, ARS, db)).toBeNull();
  });
  it("accepts table results written club-first for away games", () => {
    const m = wm({ layout: "table", scoreOrder: "club-first-or-home-away", date: "1997-03-24", score: [2, 1] });
    expect(linkToLeagueMatch(m, LIV, ARS, db)).toEqual({ match: db[1], clubIsHome: false });
  });
});

describe("chooseSide", () => {
  it("needs an exact count", () => {
    expect(chooseSide([{ goals: [goal("A")], fromOwnArticle: true }], 2)).toBeNull();
    expect(chooseSide([], 0)).toEqual([]);
  });
  it("prefers complete minutes, then the club's own article", () => {
    const own = { goals: [goal("A", null), goal("B", null)], fromOwnArticle: true };
    const other = { goals: [goal("A", 5), goal("B", 70)], fromOwnArticle: false };
    expect(chooseSide([own, other], 2)).toBe(other.goals);
    const own2 = { goals: [goal("A", 5), goal("B", 70)], fromOwnArticle: true };
    expect(chooseSide([other, own2], 2)).toBe(own2.goals);
  });
});
