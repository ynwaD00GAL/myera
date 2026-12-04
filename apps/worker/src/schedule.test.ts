import { describe, expect, it } from "vitest";
import { nextDailyRun } from "./schedule.ts";

describe("nextDailyRun", () => {
  it("picks later today or tomorrow", () => {
    expect(nextDailyRun("04:00", new Date("2026-12-04T03:00:00Z")).toISOString()).toBe("2026-12-04T04:00:00.000Z");
    expect(nextDailyRun("04:00", new Date("2026-12-04T04:00:00Z")).toISOString()).toBe("2026-12-05T04:00:00.000Z");
  });
  it("rejects bad input", () => {
    expect(() => nextDailyRun("25:00")).toThrow();
  });
});
