// Phase 0 spike: how far back does ESPN's (unofficial) feed have PL scorers and lineups?
// ESPN would only FILL GAPS in the real app: one slow request per finished match, cached forever.
// Per sample season: 1 scoreboard request (opening weekend) + 1 match summary = ~2 requests.
// Usage: node espn.ts   → writes out/espn.json
import { mkdirSync, writeFileSync } from "node:fs";
import { cachedFetch } from "./lib/cache.ts";

const SITE = "https://site.api.espn.com/apis/site/v2/sports/soccer";
// One opening Saturday (YYYYMMDD; ranges return HTTP 400) for sample seasons.
const SAMPLES: Record<string, string> = {
  "1995-96": "19950819",
  "1999-00": "19990807",
  "2002-03": "20020817",
  "2004-05": "20040814",
  "2006-07": "20060819",
  "2010-11": "20100814",
  "2015-16": "20150808",
  "2024-25": "20240817",
};

const results = [];
for (const [season, dates] of Object.entries(SAMPLES)) {
  const sb = await cachedFetch(`${SITE}/eng.1/scoreboard?dates=${dates}`, { minIntervalMs: 3000 });
  const events: any[] = sb.status === 200 ? (JSON.parse(sb.body).events ?? []) : [];
  if (!events.length) {
    results.push({ season, matchesFound: 0 });
    continue;
  }
  // Pick a match with goals so scorer coverage can be checked.
  const ev = events.find((e) => e.competitions?.[0]?.competitors?.some((c: any) => Number(c.score) > 0)) ?? events[0];
  const comps = ev.competitions[0].competitors;
  const goalsInScore = comps.reduce((n: number, c: any) => n + Number(c.score ?? 0), 0);
  const sum = await cachedFetch(`${SITE}/eng.1/summary?event=${ev.id}`, { minIntervalMs: 3000 });
  const s = sum.status === 200 ? JSON.parse(sum.body) : {};
  const keyEvents: any[] = s.keyEvents ?? [];
  const goalEvents = keyEvents.filter((k) => k.scoringPlay);
  const rosters: any[] = s.rosters ?? [];
  const lineupSizes = rosters.map((r) => (r.roster ?? []).length);
  const withStats = rosters.flatMap((r) => r.roster ?? []).filter((p: any) => (p.stats ?? []).length).length;
  results.push({
    season,
    matchesFound: events.length,
    sample: `${comps[0].team.displayName} ${comps[0].score}-${comps[1].score} ${comps[1].team.displayName}`,
    goalsInScore,
    goalEventsWithScorer: goalEvents.filter((g) => g.participants?.length).length,
    lineupPlayers: lineupSizes.join("+") || "none",
    playersWithStats: withStats,
    teamStats: (s.boxscore?.teams?.[0]?.statistics ?? []).length,
  });
}

mkdirSync("out", { recursive: true });
writeFileSync("out/espn.json", JSON.stringify(results, null, 2));
console.table(results);
