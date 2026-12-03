// Phase 0 spike: Wikipedia scorer coverage for ALL 20 clubs of one 1990s season (1996-97).
// Metric: for each club, what share of its league goals can be credited to a named scorer?
// Usage: node wikipedia90s.ts   → writes out/wikipedia90s.json   (~20 requests, 5s apart, cached)
import { mkdirSync, writeFileSync } from "node:fs";
import { fetchWikitext, leagueSection, parseClubMatches } from "./lib/wiki.ts";

const SEASON = "1996–97";
// [article club name, regex that matches the club in team1/team2 fields]
const CLUBS: [string, RegExp][] = [
  ["Arsenal F.C.", /Arsenal/], ["Aston Villa F.C.", /Aston Villa/], ["Blackburn Rovers F.C.", /Blackburn/],
  ["Chelsea F.C.", /Chelsea/], ["Coventry City F.C.", /Coventry/], ["Derby County F.C.", /Derby/],
  ["Everton F.C.", /Everton/], ["Leeds United A.F.C.", /Leeds/], ["Leicester City F.C.", /Leicester/],
  ["Liverpool F.C.", /Liverpool/], ["Manchester United F.C.", /Manchester United/], ["Middlesbrough F.C.", /Middlesbrough/],
  ["Newcastle United F.C.", /Newcastle/], ["Nottingham Forest F.C.", /Nottingham/], ["Sheffield Wednesday F.C.", /Sheffield Wed/],
  ["Southampton F.C.", /Southampton/], ["Sunderland A.F.C.", /Sunderland/], ["Tottenham Hotspur F.C.", /Tottenham/],
  ["West Ham United F.C.", /West Ham/], ["Wimbledon F.C.", /Wimbledon/],
];

const rows = [];
let totalGoals = 0, totalCredited = 0, totalMatches = 0, exactMatches = 0;
for (const [club, pattern] of CLUBS) {
  const title = `${SEASON} ${club} season`;
  const { status, wikitext } = await fetchWikitext(title);
  if (!wikitext) {
    rows.push({ club, article: status });
    continue;
  }
  const section = leagueSection(wikitext);
  const matches = section ? parseClubMatches(section, pattern) : [];
  const goals = matches.reduce((n, m) => n + m.clubGoals, 0);
  // Credit at most the real number of goals per match (guards against over-counting).
  const credited = matches.reduce((n, m) => n + Math.min(m.clubScorers.length, m.clubGoals), 0);
  const exact = matches.filter((m) => m.clubScorers.length === m.clubGoals).length;
  totalGoals += goals; totalCredited += credited; totalMatches += matches.length; exactMatches += exact;
  rows.push({
    club, article: "ok", section: section != null, layout: matches[0]?.layout ?? "-",
    matches: matches.length, goals, credited, exactMatchPct: matches.length ? Math.round((100 * exact) / matches.length) : 0,
    hasAppsTable: /Appearances and goals/i.test(wikitext),
  });
}

const summary = { season: SEASON, clubs: CLUBS.length, totalMatches, totalGoals, totalCredited,
  creditedPct: totalGoals ? +(100 * totalCredited / totalGoals).toFixed(1) : 0,
  exactMatchPct: totalMatches ? +(100 * exactMatches / totalMatches).toFixed(1) : 0 };
mkdirSync("out", { recursive: true });
writeFileSync("out/wikipedia90s.json", JSON.stringify({ summary, rows }, null, 2));
console.table(rows);
console.log(summary);
