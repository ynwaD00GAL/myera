// Phase 0 spike: what does football-data.co.uk give us for the Premier League?
// NOTE: their data page says free use is "intended for private individuals only".
// In the plan this source is for CROSS-CHECKING only unless the owner grants permission.
// Usage: node fdcouk.ts   → writes out/fdcouk.json
import { mkdirSync, writeFileSync } from "node:fs";
import { cachedFetch } from "./lib/cache.ts";
import { computeTable } from "./lib/table.ts";

const SEASONS = ["1993-94", "1996-97", "2000-01", "2005-06", "2015-16", "2024-25", "2026-27"];
const code = (s: string) => s.slice(2, 4) + s.slice(5, 7); // "2005-06" → "0506"

const STAT_COLS: Record<string, string> = {
  HTHG: "half-time score", Referee: "referee", Attendance: "attendance",
  HS: "shots", HST: "shots on target", HC: "corners", HF: "fouls",
  HY: "yellow cards", HR: "red cards", HxG: "xG", Time: "kick-off time",
};

export interface CsvMatch { date: string; home: string; away: string; ft: [number, number] }

function toIsoDate(d: string): string {
  const [dd, mm, yy] = d.split("/");
  const year = yy.length === 2 ? (Number(yy) > 50 ? `19${yy}` : `20${yy}`) : yy;
  return `${year}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
}

const summaries = [];
const allMatches: Record<string, CsvMatch[]> = {};

for (const season of SEASONS) {
  const res = await cachedFetch(`https://www.football-data.co.uk/mmz4281/${code(season)}/E0.csv`);
  if (res.status !== 200) {
    summaries.push({ season, found: false });
    continue;
  }
  const [hdrLine, ...lines] = res.body.trim().split(/\r?\n/);
  const hdr = hdrLine.split(",");
  const idx = (c: string) => hdr.indexOf(c);
  const rows = lines.map((l) => l.split(",")).filter((r) => r[idx("HomeTeam")]);
  const matches: CsvMatch[] = rows.map((r) => ({
    date: toIsoDate(r[idx("Date")]),
    home: r[idx("HomeTeam")], away: r[idx("AwayTeam")],
    ft: [Number(r[idx("FTHG")]), Number(r[idx("FTAG")])],
  }));
  allMatches[season] = matches;
  // A column only "counts" if it exists AND is filled in for most rows.
  const available = Object.entries(STAT_COLS)
    .filter(([c]) => idx(c) >= 0 && rows.filter((r) => r[idx(c)]?.trim()).length > rows.length * 0.9)
    .map(([, label]) => label);
  summaries.push({
    season, found: true,
    matches: matches.length,
    teams: new Set(matches.flatMap((m) => [m.home, m.away])).size,
    extraFields: available.join(", "),
    computedTop: computeTable(matches)[0]?.team,
  });
}

mkdirSync("out", { recursive: true });
writeFileSync("out/fdcouk.json", JSON.stringify({ summaries, matches: allMatches }, null, 2));
console.table(summaries);
