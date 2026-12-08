import { users, type Db } from "@myera/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getFollow, saveFollow, validEra } from "@/lib/account";
import { CLUB_COLORS, clubThemeCss, contrast } from "@/lib/club-colors";
import { PL_TEAMS } from "../../../packages/sources/src/teams.ts";
import { useFixtureDb } from "./pglite.ts";

let close: () => Promise<void>;
beforeAll(async () => {
  ({ close } = await useFixtureDb());
  const db = (globalThis as unknown as { myeraDb: Db }).myeraDb;
  await db.insert(users).values([
    { id: "u1", name: "Una", email: "una@example.test" },
    { id: "u2", name: "Two", email: "two@example.test" },
  ]);
});
afterAll(() => close());

describe("a user's era", () => {
  it("accepts a club and a season from its first Premier League season on", async () => {
    expect(await validEra("reds-fc", "2000-01")).toBe(true);
    expect(await validEra("amber-city", "2001-02")).toBe(true);
    expect(await validEra("amber-city", "2000-01")).toBe(false); // before Ambers came up
    expect(await validEra("nobody-fc", "2000-01")).toBe(false);
    expect(await validEra("reds-fc", "1999-00")).toBe(false);
    expect(await validEra("reds-fc", "")).toBe(false);
  });

  it("saves, replaces and reads the primary club per user", async () => {
    expect(await getFollow("u1")).toBeNull();
    await saveFollow("u1", { club: "reds-fc", from: "2000-01" });
    await saveFollow("u2", { club: "blue-rovers", from: "2001-02" });
    expect(await getFollow("u1")).toEqual({ club: "reds-fc", from: "2000-01" });

    await saveFollow("u1", { club: "amber-city", from: "2002-03" });
    expect(await getFollow("u1")).toEqual({ club: "amber-city", from: "2002-03" });
    // Changing back to an earlier club, or just the season, also works.
    await saveFollow("u1", { club: "reds-fc", from: "2001-02" });
    expect(await getFollow("u1")).toEqual({ club: "reds-fc", from: "2001-02" });
    expect(await getFollow("u2")).toEqual({ club: "blue-rovers", from: "2001-02" });
  });

  it("refuses an unknown club and keeps the old choice", async () => {
    await expect(saveFollow("u2", { club: "nobody-fc", from: "2001-02" })).rejects.toThrow(/Unknown club/);
    expect(await getFollow("u2")).toEqual({ club: "blue-rovers", from: "2001-02" });
  });
});

describe("club colours", () => {
  it("covers every Premier League club in the registry", () => {
    expect(PL_TEAMS.map((t) => t.slug).filter((s) => !CLUB_COLORS[s])).toEqual([]);
  });

  it("keeps header text readable (WCAG AA, 4.5:1)", () => {
    const poor = Object.entries(CLUB_COLORS).filter(([, c]) => contrast(c.primary, c.ink) < 4.5);
    expect(poor.map(([s]) => s)).toEqual([]);
  });

  it("writes one theme rule per club", () => {
    const css = clubThemeCss();
    expect(css.split("\n")).toHaveLength(Object.keys(CLUB_COLORS).length);
    expect(css).toContain('html[data-club="liverpool"]{--club:#c8102e;--club-ink:#ffffff;');
  });
});
