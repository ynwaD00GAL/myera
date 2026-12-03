// Phase 0 spike: what does the football-data.org FREE key give us for the Premier League?
// The token is read from .env (never printed, never part of a cached URL).
// Requests are spaced 7s apart to stay under the free tier's ~10/min.
// Usage: node --env-file=.env footballdataorg.ts   → writes out/footballdataorg.json
import { mkdirSync, writeFileSync } from "node:fs";
import { cachedFetch } from "./lib/cache.ts";

const token = process.env.FOOTBALL_DATA_TOKEN;
if (!token) throw new Error("FOOTBALL_DATA_TOKEN missing: run with --env-file=.env");
const API = "https://api.football-data.org/v4";
const get = (path: string) =>
  cachedFetch(`${API}${path}`, { minIntervalMs: 7000, headers: { "X-Auth-Token": token } });
const json = (r: { status: number; body: string }) => (r.body.startsWith("{") ? JSON.parse(r.body) : {});

const report: Record<string, unknown> = {};

// 1. Competition + current season
const comp = await get("/competitions/PL");
const c = json(comp);
report.competition = { status: comp.status, plan: c.plan, currentSeason: c.currentSeason?.startDate,
  matchday: c.currentSeason?.currentMatchday, seasonsListed: c.seasons?.length };

// 2. Current season matches (fixtures + results)
const ms = await get("/competitions/PL/matches");
const matches: any[] = json(ms).matches ?? [];
const finished = matches.filter((m) => m.status === "FINISHED");
report.matches = { status: ms.status, total: matches.length, finished: finished.length,
  scheduled: matches.filter((m) => ["SCHEDULED", "TIMED"].includes(m.status)).length,
  sampleKeys: Object.keys(matches[0] ?? {}),
  hasRefereesInList: finished.some((m) => (m.referees ?? []).length) };

// 3. One finished match in detail: are goals / lineups / bookings included on the free tier?
if (finished.length) {
  const last = finished[finished.length - 1];
  const md = json(await get(`/matches/${last.id}`));
  report.matchDetail = {
    match: `${md.homeTeam?.shortName} ${md.score?.fullTime?.home}-${md.score?.fullTime?.away} ${md.awayTeam?.shortName}`,
    goals: md.goals === undefined ? "field absent" : (md.goals ?? []).length,
    bookings: md.bookings === undefined ? "field absent" : (md.bookings ?? []).length,
    lineupHome: md.homeTeam?.lineup === undefined ? "field absent" : (md.homeTeam.lineup ?? []).length,
    topLevelKeys: Object.keys(md),
  };
}

// 4. Standings, top scorers, one squad
const st = await get("/competitions/PL/standings");
const table = json(st).standings?.[0]?.table ?? [];
report.standings = { status: st.status, rows: table.length,
  leader: table[0] ? `${table[0].team.shortName} ${table[0].points}` : null };

const sc = await get("/competitions/PL/scorers?limit=5");
report.scorers = { status: sc.status,
  top: (json(sc).scorers ?? []).map((s: any) => `${s.player.name} ${s.goals}g ${s.assists ?? "?"}a`) };

const teamId = table[0]?.team?.id;
if (teamId) {
  const tm = json(await get(`/teams/${teamId}`));
  report.squad = { team: tm.shortName, players: (tm.squad ?? []).length,
    sample: (tm.squad ?? []).slice(0, 3).map((p: any) => `${p.name} (${p.position})`) };
}

// 5. History depth on the free tier
for (const season of [2023, 2020]) {
  const h = await get(`/competitions/PL/matches?season=${season}`);
  report[`season${season}`] = { status: h.status, matches: (json(h).matches ?? []).length,
    message: h.status !== 200 ? json(h).message : undefined };
}

mkdirSync("out", { recursive: true });
writeFileSync("out/footballdataorg.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
