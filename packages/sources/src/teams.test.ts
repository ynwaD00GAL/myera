import { describe, expect, it } from "vitest";
import { findTeam, normalizeTeamName, PL_TEAMS } from "./teams.ts";

describe("teams", () => {
  it("has 51 unique clubs", () => {
    expect(PL_TEAMS).toHaveLength(51);
    expect(new Set(PL_TEAMS.map((t) => t.slug)).size).toBe(51);
    expect(new Set(PL_TEAMS.map((t) => t.tla)).size).toBe(51);
  });

  it("normalizes suffixes, ampersands and punctuation", () => {
    expect(normalizeTeamName("Brighton & Hove Albion FC")).toBe("brighton and hove albion");
    expect(normalizeTeamName("A.F.C. Bournemouth")).toBe("bournemouth");
  });

  it.each([
    ["Manchester United FC", "manchester-united"],
    ["Man Utd", "manchester-united"],
    ["AFC Bournemouth", "bournemouth"],
    ["Nott'm Forest", "nottingham-forest"],
    ["Wolverhampton Wanderers FC", "wolverhampton-wanderers"],
    ["Tottenham Hotspur FC", "tottenham-hotspur"],
    ["Queens Park Rangers FC", "queens-park-rangers"],
  ])("finds %s", (raw, slug) => {
    expect(findTeam(raw)?.slug).toBe(slug);
  });

  it("does not guess unknown names", () => {
    expect(findTeam("Real Madrid")).toBeUndefined();
    expect(findTeam("Manchester")).toBeUndefined();
  });
});
