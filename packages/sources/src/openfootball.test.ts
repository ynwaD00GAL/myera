import { describe, expect, it } from "vitest";
import { openfootballSeasonUrl, parseOpenfootball, seasonLabel } from "./openfootball.ts";

describe("openfootball", () => {
  it("builds season URLs (archive folders before 2000)", () => {
    expect(seasonLabel(1999)).toBe("1999-00");
    expect(openfootballSeasonUrl(1992)).toMatch(/\/archive\/1990s\/1992-93\/1-premierleague\.txt$/);
    expect(openfootballSeasonUrl(2024)).toMatch(/\/master\/2024-25\/1-premierleague\.txt$/);
  });

  it("parses style A with times and half-time scores, inferring years", () => {
    const m = parseOpenfootball(
      ["= English Premier League 2024/25", "", "Matchday 1", "Fri Aug 16", "  20:00  Manchester United FC  v Fulham FC   1-0 (0-0)", "Sat Jan 4", "  12:30  Arsenal FC  v Chelsea FC"].join("\n"),
      2024,
    );
    expect(m).toEqual([
      { date: "2024-08-16", home: "Manchester United FC", away: "Fulham FC", score: [1, 0], halfTime: [0, 0] },
      { date: "2025-01-04", home: "Arsenal FC", away: "Chelsea FC", score: null, halfTime: null },
    ]);
  });

  it("parses style B (rsssf) and ignores comments", () => {
    const m = parseOpenfootball("Aug 15\n  Arsenal   2-4 Norwich City  # opening day\n<!-- hidden v x 1-1 -->", 1992);
    expect(m).toEqual([{ date: "1992-08-15", home: "Arsenal", away: "Norwich City", score: [2, 4], halfTime: null }]);
  });
});

describe("openfootball year inference", () => {
  it("rolls yearless dates forward when they would go back in time (July 2020 restart)", () => {
    const m = parseOpenfootball("Sat Mar 7\n  Liverpool  2-1  Bournemouth\nSun Jun 21\n  Everton  0-0  Liverpool\nThu Jul 2\n  Man City  4-0  Liverpool", 2019);
    expect(m.map((x) => x.date)).toEqual(["2020-03-07", "2020-06-21", "2020-07-02"]);
  });
});
