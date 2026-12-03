// Wikipedia club-season article helpers for the Phase 0 spike.
// Two layouts are handled for the league section:
//   1) {{Football box}} templates (goals1/goals2 with {{goal|min}} markers): newer articles
//   2) a results wikitable with a "Scorers" column (club's own scorers, no minutes): older articles
import { cachedFetch } from "./cache.ts";

export interface Goal { player: string; minute: string | null; pen: boolean; og: boolean }
export interface ClubMatch {
  layout: "footballbox" | "table";
  opponent: string;
  clubGoals: number;
  oppGoals: number;
  clubScorers: Goal[]; // only the club's side (comparable across both layouts)
}

export async function fetchWikitext(title: string): Promise<{ status: string; wikitext?: string }> {
  const url = `https://en.wikipedia.org/w/api.php?action=parse&format=json&formatversion=2&prop=wikitext&redirects=1&page=${encodeURIComponent(title)}`;
  const res = await cachedFetch(url, { minIntervalMs: 5000 });
  if (res.status !== 200 || !res.body.startsWith("{")) return { status: `error ${res.status}` };
  const json = JSON.parse(res.body);
  return json.parse ? { status: "ok", wikitext: json.parse.wikitext } : { status: "missing" };
}

/** The league section, matching headings like "===FA Premier League===" or "===[[1996–97 FA Premier League|Premier League]]===". */
export function leagueSection(wt: string): string | null {
  const re = /^(=+)\s*(?:\[\[[^|\]]*\|)?\s*(?:FA )?Premier (?:League|Division)\s*(?:\]\])?\s*\1\s*$/im;
  const m = wt.match(re);
  if (!m || m.index == null) return null;
  const level = m[1].length;
  const rest = wt.slice(wt.indexOf("\n", m.index) + 1);
  // Stop at the next heading of the same or higher level.
  const end = rest.search(new RegExp(String.raw`^={1,${level}}[^=]`, "m"));
  return end < 0 ? rest : rest.slice(0, end);
}

function field(box: string, name: string): string {
  const m = box.match(new RegExp(String.raw`\|\s*${name}\s*=([\s\S]*?)(?=\n\s*\||\n\}\})`));
  return m ? m[1].trim() : "";
}

/** "[[Mohamed Salah|Salah]] {{goal|23|pen.|67}}<br />..." → one Goal per minute. */
export function parseGoalTemplates(s: string): Goal[] {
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

/** "[[Darren Huckerby|Huckerby]] (2), [[Dion Dublin|Dublin]], Smith (o.g.)" → Goals without minutes. */
export function parseScorerCell(cell: string): Goal[] {
  const goals: Goal[] = [];
  const cleaned = cell.replace(/<ref[\s\S]*?(<\/ref>|\/>)/g, "").replace(/\{\{[^}]*\}\}/g, "");
  for (const raw of cleaned.split(/,|<br\s*\/?>/i)) {
    const part = raw.trim();
    if (!part) continue;
    const link = part.match(/\[\[([^|\]]+)/);
    const name = link?.[1] ?? part.replace(/\(.*?\)|\d+/g, "").trim();
    if (!name) continue;
    const n = Number(part.match(/\((\d+)\)|\s(\d+)\s*$/)?.slice(1).find(Boolean) ?? 1);
    const og = /o\.?g\.?|own goal/i.test(part);
    const pen = /pen/i.test(part);
    for (let i = 0; i < n; i++) goals.push({ player: link ? name : `(unlinked) ${name}`, minute: null, pen, og });
  }
  return goals;
}

/** All league matches for the club, from either layout. `clubPattern` matches the club's link/name. */
export function parseClubMatches(section: string, clubPattern: RegExp): ClubMatch[] {
  const out: ClubMatch[] = [];

  for (const box of section.match(/\{\{\s*football ?box[\s\S]*?\n\}\}/gi) ?? []) {
    const score = field(box, "score").match(/(\d+)\s*[–-]\s*(\d+)/);
    if (!score) continue;
    const clubIsHome = clubPattern.test(field(box, "team1"));
    const [g1, g2] = [Number(score[1]), Number(score[2])];
    out.push({
      layout: "footballbox",
      opponent: field(box, clubIsHome ? "team2" : "team1"),
      clubGoals: clubIsHome ? g1 : g2,
      oppGoals: clubIsHome ? g2 : g1,
      clubScorers: parseGoalTemplates(field(box, clubIsHome ? "goals1" : "goals2")),
    });
  }
  if (out.length) return out;

  // Table layout: header row tells us which column is which.
  for (const table of section.match(/\{\|[\s\S]*?\n\|\}/g) ?? []) {
    // Header cells may be on one line ("!A!!B") or one per line ("!A\n!B").
    const header = (table.match(/^!.*$/gm) ?? [])
      .flatMap((l) => l.slice(1).split("!!"))
      .map((h) => h.replace(/<br\s*\/?>.*/i, "").trim().toLowerCase());
    const col = (name: string) => header.findIndex((h) => h.includes(name));
    const [iOpp, iRes, iSc] = [col("opponent"), col("result"), col("scorer")];
    if (iOpp < 0 || iRes < 0) continue;
    const body = table.replace(/\n\|\}\s*$/, ""); // drop the closing "|}" so it doesn't land in the last cell
    for (const row of body.split(/\n\|-[^\n]*/).slice(1)) {
      if (/^\s*!/m.test(row)) continue; // header row
      // Data cells may be on one line ("|a||b") or one per line ("|a\n|b").
      const cells = row.split("\n").filter((l) => l.startsWith("|"))
        .flatMap((l) => l.slice(1).split("||")).map((c) => c.trim());
      const res = cells[iRes]?.match(/(\d+)\s*[–-]\s*(\d+)/);
      if (!res) continue;
      out.push({
        layout: "table",
        opponent: cells[iOpp] ?? "",
        clubGoals: Number(res[1]), // these tables list the club's goals first
        oppGoals: Number(res[2]),
        clubScorers: iSc >= 0 ? parseScorerCell(cells[iSc] ?? "") : [],
      });
    }
  }
  return out;
}
