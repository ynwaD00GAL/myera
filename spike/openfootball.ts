// Phase 0 spike: what does openfootball (CC0) give us for the Premier League?
// Usage: node openfootball.ts   → writes out/openfootball.json
import { mkdirSync, writeFileSync } from "node:fs";
import { cachedFetch } from "./lib/cache.ts";
import { parseFootballTxt, type TxtMatch } from "./lib/footballtxt.ts";
import { computeTable } from "./lib/table.ts";

const SEASONS = ["1992-93", "1996-97", "2000-01", "2005-06", "2015-16", "2024-25", "2026-27"];
const RAW = "https://raw.githubusercontent.com/openfootball/england/master";
const API = "https://api.github.com/repos/openfootball/england/contents";

async function findSeasonFile(season: string): Promise<string | null> {
  const start = Number(season.slice(0, 4));
  const dir = start < 2000 ? `archive/${Math.floor(start / 10) * 10}s/${season}` : season;
  const res = await cachedFetch(`${API}/${dir}`);
  if (res.status !== 200) return null;
  const files: { name: string }[] = JSON.parse(res.body);
  const pl = files.find((f) => /^1-premier/i.test(f.name)) ?? files.find((f) => /^1-/.test(f.name));
  return pl ? `${RAW}/${dir}/${pl.name}` : null;
}

const summaries = [];
const allMatches: Record<string, TxtMatch[]> = {};

for (const season of SEASONS) {
  const url = await findSeasonFile(season);
  if (!url) {
    summaries.push({ season, found: false });
    continue;
  }
  const res = await cachedFetch(url);
  const matches = parseFootballTxt(res.body, Number(season.slice(0, 4)));
  allMatches[season] = matches;
  const played = matches.filter((m) => m.ft);
  const teams = new Set(matches.flatMap((m) => [m.home, m.away]));
  const table = computeTable(matches);
  summaries.push({
    season, found: true, url,
    teams: teams.size,
    expectedMatches: teams.size * (teams.size - 1),
    parsedMatches: matches.length,
    played: played.length,
    withHalfTime: played.filter((m) => m.ht).length,
    withDate: matches.filter((m) => m.date).length,
    hasGoalScorers: /\(\d+'|\d+'\s*(pen|og)?/i.test(res.body), // minute markers like 23' would indicate scorers
    computedTop3: table.slice(0, 3).map((r) => `${r.team} ${r.pts}`),
  });
}

mkdirSync("out", { recursive: true });
writeFileSync("out/openfootball.json", JSON.stringify({ summaries, matches: allMatches }, null, 2));
console.table(summaries.map(({ url, computedTop3, ...s }) => ({ ...s, top: computedTop3?.[0] })));
