import { describe, expect, it } from "vitest";
import { currentSeasonStartYear, expectedTeamCount } from "./seasons.ts";

describe("seasons", () => {
  it("rolls over in July", () => {
    expect(currentSeasonStartYear(new Date("2026-12-03"))).toBe(2026);
    expect(currentSeasonStartYear(new Date("2027-05-20"))).toBe(2026);
    expect(currentSeasonStartYear(new Date("2027-07-01"))).toBe(2027);
  });
  it("knows the 22-club seasons", () => {
    expect(expectedTeamCount(1994)).toBe(22);
    expect(expectedTeamCount(1995)).toBe(20);
  });
});
