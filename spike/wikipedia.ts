// Phase 0 spike: can Wikipedia club-season articles (CC BY-SA) supply Premier League goal scorers?
// Reads wikitext through the official MediaWiki API (cached), finds the "Premier League" section's
// {{Football box}} templates, and checks that listed goals add up to the final score.
// Usage: node wikipedia.ts   → writes out/wikipedia.json
import { mkdirSync, writeFileSync } from "node:fs";
import { cachedFetch } from "./lib/cache.ts";

const SAMPLES = [
  "1993–94 Arsenal F.C. season",
  "1995–96 Liverpool F.C. season",
  "1996–97 Wimbledon F.C. season",
  "1998–99 Coventry City F.C. season",
  "2000–01 Southampton F.C. season",
  "2005–06 Bolton Wanderers F.C. season",
  "2005–06 Liverpool F.C. season",
  "2010–11 Blackpool F.C. season",
  "2015–16 Leicester City F.C. season",
  "2015–16 Liverpool F.C. season",
  "2022–23 Brentford F.C. season",
  "2024–25 Liverpool F.C. season",
];

interface Goal { player: string; minute: string; pen: boolean; og: boolean }

function field(box: string, name: string): string {
  const m = box.match(new RegExp(String.raw`\|\s*${name}\s*=([\s\S]*?)(?=\n\s*\||\n\}\})`));
  return m ? m[1].trim() : "";
}

// "[[Mohamed Salah|Salah]] {{goal|23|pen.|67}}<br />[[X]] {{goal|90+2}}" → one Goal per minute.
function parseGoals(s: string): Goal[] {
  const goals: Goal[] = [];
  for (const part of s.split(/<br\s*\/?>|\n\*/i)) {
    const link = part.match(/\[\[([^|\]]+)/);
    for (const t of part.matchAll(/\{\{\s*goal\s*\|([^}]*)\}\}/gi)) {
      const params = t[1].split("|").map((p) => p.trim());
      params.forEach((p, i) => {
        if (!/^\d+(\+\d+)?'?$/.test(p)) return;
        const mod = (params[i + 1] ?? "").toLowerCase();
        goals.push({ player: link?.[1] ?? "(unlinked)", minute: p, pen: mod.startsWith("pen"), og: mod.startsWith("o") });
      });
    }
  }
  return goals;
}

function premierLeagueSection(wt: string): string | null {
  const start = wt.search(/^(=+)\s*(FA )?Premier (League|Division)\s*\1\s*$/im);
  if (start < 0) return null;
  const level = wt.slice(start).match(/^=+/)![0].length;
  const lineEnd = wt.indexOf("\n", start);
  const rest = wt.slice(lineEnd + 1); // skip the heading line itself
  const end = rest.search(new RegExp(String.raw`^={1,${level}}[^=]`, "m"));
  return end < 0 ? rest : rest.slice(0, end);
}

const results = [];
for (const title of SAMPLES) {
  const url = `https://en.wikipedia.org/w/api.php?action=parse&format=json&formatversion=2&prop=wikitext&redirects=1&page=${encodeURIComponent(title)}`;
  const res = await cachedFetch(url, { minIntervalMs: 5000 });
  if (res.status !== 200 || !res.body.startsWith("{")) {
    results.push({ title, exists: `error ${res.status}: ${res.body.slice(0, 60)}` });
    continue;
  }
  const json = JSON.parse(res.body);
  if (!json.parse) {
    results.push({ title, exists: false });
    continue;
  }
  const section = premierLeagueSection(json.parse.wikitext);
  const boxes = section?.match(/\{\{\s*football ?box[\s\S]*?\n\}\}/gi) ?? [];
  let consistent = 0, withScore = 0, goalsTotal = 0, linked = 0;
  for (const box of boxes) {
    const score = field(box, "score").match(/(\d+)\s*[–-]\s*(\d+)/);
    if (!score) continue;
    withScore++;
    const g1 = parseGoals(field(box, "goals1")), g2 = parseGoals(field(box, "goals2"));
    goalsTotal += g1.length + g2.length;
    linked += [...g1, ...g2].filter((g) => g.player !== "(unlinked)").length;
    if (g1.length === Number(score[1]) && g2.length === Number(score[2])) consistent++;
  }
  results.push({
    title, exists: true,
    plSectionFound: section != null,
    matchBoxes: boxes.length,
    withScore,
    goalsAddUp: consistent,
    goalsParsed: goalsTotal,
    linkedScorerPct: goalsTotal ? Math.round((100 * linked) / goalsTotal) : 0,
  });
}

mkdirSync("out", { recursive: true });
writeFileSync("out/wikipedia.json", JSON.stringify(results, null, 2));
console.table(results);
