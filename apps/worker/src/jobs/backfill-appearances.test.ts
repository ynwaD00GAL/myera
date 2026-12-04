import { describe, expect, it } from "vitest";
import { toAppearances } from "./backfill-appearances.ts";

const row = (a: number, b: number | null) => ({ player: "x", linked: true, a, b, goals: null });

describe("toAppearances", () => {
  it("starts(subs)", () => {
    expect(toAppearances(row(30, 1), "starts+subs")).toEqual({ starts: 30, subAppearances: 1, appearances: 31 });
    expect(toAppearances(row(30, null), "starts+subs")).toEqual({ starts: 30, subAppearances: 0, appearances: 30 });
  });
  it("total(subs)", () => {
    expect(toAppearances(row(31, 1), "total+subs")).toEqual({ starts: 30, subAppearances: 1, appearances: 31 });
  });
  it("total only", () => {
    expect(toAppearances(row(31, null), "total")).toEqual({ starts: null, subAppearances: null, appearances: 31 });
  });
});
