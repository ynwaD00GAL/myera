import { describe, expect, it } from "vitest";
import { fdMatchesUrl, isFdOk, mapFdStatus, parseFdStandings, ukDate } from "./footballdata.ts";

describe("football-data.org helpers", () => {
  it("maps statuses", () => {
    expect(mapFdStatus("TIMED")).toBe("scheduled");
    expect(mapFdStatus("PAUSED")).toBe("live");
    expect(mapFdStatus("FINISHED")).toBe("finished");
    expect(mapFdStatus("POSTPONED")).toBe("postponed");
  });
  it("uses the UK calendar date", () => {
    expect(ukDate("2026-08-21T19:00:00Z")).toBe("2026-08-21");
    expect(ukDate("2026-08-21T23:30:00Z")).toBe("2026-08-22"); // BST
    expect(ukDate("2026-12-05T23:30:00Z")).toBe("2026-12-05"); // GMT
  });
  it("builds URLs without the token", () => {
    expect(fdMatchesUrl()).toBe("https://api.football-data.org/v4/competitions/PL/matches");
    expect(fdMatchesUrl({ from: "2026-12-05", to: "2026-12-05" })).toContain("dateFrom=2026-12-05&dateTo=2026-12-05");
  });
  it("recognises error bodies and reads the TOTAL table", () => {
    expect(isFdOk('{"errorCode":429,"message":"slow down"}')).toBe(false);
    expect(isFdOk("<html>")).toBe(false);
    const rows = parseFdStandings(JSON.stringify({ standings: [{ type: "HOME", table: [] }, { type: "TOTAL", table: [{ position: 1 }] }] }));
    expect(rows).toEqual([{ position: 1 }]);
  });
});
