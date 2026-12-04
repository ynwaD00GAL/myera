/**
 * Season player statistics from Wikipedia club-season articles: league appearances
 * (starts and substitute appearances where given) and league goals per player.
 *
 * Two families are read:
 *  - templates: {{Efs player|...|20+1|0|...}} / {{Extended football squad player}}
 *    (one apps/goals pair per competition, in the order of the start template);
 *  - hand-written wikitables with a (multi-row) header such as
 *    "League | FA Cup | ... " over "Apps | Goals", cells like "30(1)" or "31 (1)".
 *
 * A value "a(b)" or "a+b" is read as two numbers; whether a means starts or total
 * appearances is decided by the worker, which checks the sums (11 starters a match).
 */
import { firstLinkOrText, stripNoise } from "./wikipedia.ts";

export interface SquadStatRow {
  player: string;
  linked: boolean;
  /** First number of the league apps cell. */
  a: number;
  /** Second number ("(b)" or "+b"), or null when the cell had only one number. */
  b: number | null;
  goals: number | null;
}

export interface SquadStatTable {
  format: "template" | "table";
  rows: SquadStatRow[];
}

/** Turn a stats cell into plain text: {{sort|31.5|30(2)}} → 30(2), {{0}}5 → 5. */
export function statCellText(cell: string): string {
  let s = stripNoise(cell);
  for (let i = 0; i < 3; i++) {
    s = s
      .replace(/\{\{\s*0+\s*\}\}/g, "")
      .replace(/\{\{\s*(?:sort|sortname|nts|ntsh|hs)\s*\|[^{}]*?\|([^{}|]*)\}\}/gi, "$1")
      .replace(/\{\{[^{}]*\}\}/g, "");
  }
  return s
    .replace(/\[\[[^|\]]*\|([^\]]*)\]\]/g, "$1")
    .replace(/\[\[([^\]]*)\]\]/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .trim();
}

/** "30(1)", "30 (1)", "20+1", "34", "–" → [a, b]. */
export function parseAppsValue(cell: string): { a: number; b: number | null } | null {
  const t = statCellText(cell);
  if (/^[-–—]?$/.test(t)) return { a: 0, b: null };
  const m = /^(\d{1,2})\s*(?:\(\s*(\d{1,2})\s*\)|\+\s*(\d{1,2}))?\s*\*?$/.exec(t);
  if (!m) return null;
  const b = m[2] ?? m[3];
  return { a: Number(m[1]), b: b === undefined ? null : Number(b) };
}

function parseGoalsValue(cell: string): number | null {
  const t = statCellText(cell);
  if (/^[-–—]?$/.test(t)) return 0;
  const m = /^(\d{1,2})\b/.exec(t);
  return m ? Number(m[1]) : null;
}

/** {{sortname|First|Last|link}} → [[link|First Last]] so names resolve like links. */
function expandSortname(s: string): string {
  return s.replace(/\{\{\s*sortname\s*\|([^|{}]*)\|([^|{}]*)((?:\|[^{}]*)?)\}\}/gi, (_m, first: string, last: string, rest: string) => {
    const params = rest.split("|").slice(1);
    if (params.some((p) => /^\s*nolink\s*=\s*\S/.test(p))) return `${first} ${last}`.trim();
    const link = params.find((p) => p.trim() && !p.includes("="))?.trim();
    const name = `${first} ${last}`.trim();
    return link ? `[[${link}|${name}]]` : `[[${name}]]`;
  });
}

const LEAGUE_RE = /premier league|premiership|\bleague\b|^pl$|^pl\b|^epl\b/;
const NOT_LEAGUE_RE = /cup|europ|champions|uefa|total|overall|all comp|other|play-?off|shield|discipline/;

/** {{Efs start|...}} + {{Efs player|...}} (and the long "Extended football squad" names). */
function parseTemplates(wt: string): SquadStatTable | null {
  const start = /\{\{\s*(?:efs|extended football squad) start\s*((?:\|[^\n]*?)?)\}\}/i.exec(wt);
  let leagueIdx = 0;
  if (start) {
    const comps = start[1]!.split("|").slice(1).map((c) => statCellText(c).toLowerCase()).filter((c) => !c.includes("="));
    const i = comps.findIndex((c) => LEAGUE_RE.test(c) && !NOT_LEAGUE_RE.test(c));
    leagueIdx = i >= 0 ? i : 0;
  }
  const rows: SquadStatRow[] = [];
  for (const m of wt.matchAll(/\{\{\s*(?:efs|extended football squad) player\s*\|((?:[^{}]|\{\{[^{}]*\}\})*)\}\}/gi)) {
    const params = m[1]!.split(/\|(?![^{]*\}\}|[^[]*\]\])/);
    const named = new Map<string, string>();
    const positional: string[] = [];
    for (const p of params) {
      const kv = /^\s*([a-z_]+)\s*=([\s\S]*)$/i.exec(p);
      if (kv) named.set(kv[1]!.toLowerCase(), kv[2]!.trim());
      else positional.push(p.trim());
    }
    const who = firstLinkOrText(expandSortname(named.get("name") ?? ""));
    if (!who.name) continue;
    const apps = parseAppsValue(positional[leagueIdx * 2] ?? "");
    if (!apps) continue;
    rows.push({ player: who.name, linked: who.linked, ...apps, goals: parseGoalsValue(positional[leagueIdx * 2 + 1] ?? "") });
  }
  return rows.length ? { format: "template", rows } : null;
}

type Cell = { head: boolean; text: string; colspan: number; rowspan: number };

function splitCells(row: string): Cell[] {
  const cells: Cell[] = [];
  for (const line of row.split("\n")) {
    if (!/^[|!]/.test(line) || line.startsWith("|}") || line.startsWith("|+")) continue;
    const head = line.startsWith("!");
    // "||a||b" continues a row started by a header cell on the previous line.
    const body = line.startsWith("||") ? line.slice(2) : line.slice(1);
    for (const raw of body.split(head ? /!!|\|\|/ : "||")) {
      const attr = /^\s*((?:[a-z-]+\s*=\s*(?:"[^"]*"|[^\s|]+)\s*)+)\|(?!\|)/i.exec(raw);
      const attrs = attr?.[1] ?? "";
      cells.push({
        head,
        text: attr ? raw.slice(attr[0].length) : raw,
        colspan: Number(/colspan\s*=\s*"?(\d+)/i.exec(attrs)?.[1] ?? 1),
        rowspan: Number(/rowspan\s*=\s*"?(\d+)/i.exec(attrs)?.[1] ?? 1),
      });
    }
  }
  return cells;
}

/** Every wikitable that looks like a squad stats table with a league apps column. */
function parseTables(wt: string): SquadStatTable[] {
  const out: SquadStatTable[] = [];
  for (const tm of wt.matchAll(/\{\|[\s\S]*?\n\|\}/g)) {
    const rows = tm[0].replace(/\n\|\}\s*$/, "").split(/\n\|-[^\n]*/).map(splitCells).filter((r) => r.length);
    // Header rows: leading rows made only of header cells.
    const headerRows: Cell[][] = [];
    for (const r of rows) {
      if (r.every((c) => c.head)) headerRows.push(r);
      else break;
    }
    if (!headerRows.length || headerRows.length > 3) continue;

    // Expand rowspan/colspan into one label per column.
    const grid: string[][] = [];
    headerRows.forEach((r, ri) => {
      grid[ri] ??= [];
      let col = 0;
      for (const c of r) {
        while (grid[ri]![col] !== undefined) col++;
        const label = statCellText(c.text).toLowerCase();
        for (let dr = 0; dr < c.rowspan; dr++) for (let dc = 0; dc < c.colspan; dc++) {
          (grid[ri + dr] ??= [])[col + dc] = label;
        }
        col += c.colspan;
      }
    });
    const width = Math.max(...grid.map((g) => g.length));
    const labels = Array.from({ length: width }, (_, i) => [...new Set(grid.map((g) => g[i] ?? ""))].filter(Boolean).join(" "));

    const iName = labels.findIndex((l) => /\b(name|player)\b/.test(l));
    const isLeague = (l: string) => LEAGUE_RE.test(l) && !NOT_LEAGUE_RE.test(l);
    let iApps = labels.findIndex((l) => isLeague(l) && /app|start/.test(l));
    const iGoals = labels.findIndex((l) => isLeague(l) && /goal|gls/.test(l));
    if (iApps < 0 && headerRows.length === 1) iApps = labels.findIndex((l) => isLeague(l)); // single "PL" column of "33 (3)"
    if (iName < 0 || iApps < 0) continue;

    const statRows: SquadStatRow[] = [];
    for (const r of rows.slice(headerRows.length)) {
      const cells: string[] = [];
      for (const c of r) for (let k = 0; k < c.colspan; k++) cells.push(k ? "" : c.text);
      if (cells.length < Math.min(width, iApps + 1)) continue;
      const who = firstLinkOrText(expandSortname(cells[iName] ?? ""));
      const apps = parseAppsValue(cells[iApps] ?? "");
      if (!who.name || !apps || /^total/i.test(who.name)) continue;
      statRows.push({ player: who.name, linked: who.linked, ...apps, goals: iGoals >= 0 ? parseGoalsValue(cells[iGoals] ?? "") : null });
    }
    if (statRows.length >= 10) out.push({ format: "table", rows: statRows });
  }
  return out;
}

/** Candidate league stats tables in an article, best guesses first. */
export function parseSquadStats(wikitext: string): SquadStatTable[] {
  const wt = wikitext.replace(/<!--[\s\S]*?-->/g, "");
  const t = parseTemplates(wt);
  return [...(t ? [t] : []), ...parseTables(wt)];
}

export type AppsSemantics = "starts+subs" | "total+subs" | "total";

/**
 * Decide what the numbers mean by checking them against the 11 starters per match:
 * starts must sum to 11 × matches (within `tolerance`, for one-off typos in the
 * article); total appearances must lie between that and 11 × matches + maxSubs × matches.
 */
export function interpretApps(
  rows: readonly SquadStatRow[],
  matches: number,
  maxSubsPerMatch: number,
  tolerance = 2,
): AppsSemantics | null {
  const sumA = rows.reduce((n, r) => n + r.a, 0);
  const sumB = rows.reduce((n, r) => n + (r.b ?? 0), 0);
  const starts = 11 * matches;
  if (rows.some((r) => r.b !== null)) {
    const dStarts = Math.abs(sumA - starts);
    const dTotal = Math.abs(sumA - sumB - starts);
    if (Math.min(dStarts, dTotal) > tolerance) return null;
    return dStarts <= dTotal ? "starts+subs" : "total+subs";
  }
  return sumA >= starts - tolerance && sumA <= starts + maxSubsPerMatch * matches ? "total" : null;
}
