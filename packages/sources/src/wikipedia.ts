/**
 * Wikipedia (CC BY-SA) club-season articles, read through the official MediaWiki
 * API. Gives league goal scorers back to 1992-93: newer articles use {{Football box}}
 * templates (both teams' scorers, with minutes); older ones use a results table with
 * a "Scorers" column (the club's own scorers, sometimes without minutes).
 *
 * Parsing is deliberately lenient here; the worker only accepts a team's scorers for
 * a match when they line up exactly with the stored result.
 */

export const WIKI_API = "https://en.wikipedia.org/w/api.php";
/** Wikimedia asks for serial requests; we keep well clear of any limit. */
export const WIKI_MIN_INTERVAL_MS = 5000;

/** Each club's Wikipedia article title (season articles are "<season> <title> season"). */
export const WIKI_CLUB_TITLES: Readonly<Record<string, readonly string[]>> = {
  arsenal: ["Arsenal F.C."],
  "aston-villa": ["Aston Villa F.C."],
  barnsley: ["Barnsley F.C."],
  "birmingham-city": ["Birmingham City F.C."],
  "blackburn-rovers": ["Blackburn Rovers F.C."],
  blackpool: ["Blackpool F.C."],
  "bolton-wanderers": ["Bolton Wanderers F.C."],
  bournemouth: ["AFC Bournemouth", "A.F.C. Bournemouth"],
  "bradford-city": ["Bradford City A.F.C.", "Bradford City F.C."],
  brentford: ["Brentford F.C."],
  brighton: ["Brighton & Hove Albion F.C."],
  burnley: ["Burnley F.C."],
  "cardiff-city": ["Cardiff City F.C."],
  "charlton-athletic": ["Charlton Athletic F.C."],
  chelsea: ["Chelsea F.C."],
  "coventry-city": ["Coventry City F.C."],
  "crystal-palace": ["Crystal Palace F.C."],
  "derby-county": ["Derby County F.C."],
  everton: ["Everton F.C."],
  fulham: ["Fulham F.C."],
  "huddersfield-town": ["Huddersfield Town A.F.C.", "Huddersfield Town F.C."],
  "hull-city": ["Hull City A.F.C.", "Hull City F.C."],
  "ipswich-town": ["Ipswich Town F.C."],
  "leeds-united": ["Leeds United F.C.", "Leeds United A.F.C."],
  "leicester-city": ["Leicester City F.C."],
  liverpool: ["Liverpool F.C."],
  "luton-town": ["Luton Town F.C."],
  "manchester-city": ["Manchester City F.C."],
  "manchester-united": ["Manchester United F.C."],
  middlesbrough: ["Middlesbrough F.C."],
  "newcastle-united": ["Newcastle United F.C."],
  "norwich-city": ["Norwich City F.C."],
  "nottingham-forest": ["Nottingham Forest F.C."],
  "oldham-athletic": ["Oldham Athletic A.F.C.", "Oldham Athletic F.C."],
  portsmouth: ["Portsmouth F.C."],
  "queens-park-rangers": ["Queens Park Rangers F.C."],
  reading: ["Reading F.C."],
  "sheffield-united": ["Sheffield United F.C."],
  "sheffield-wednesday": ["Sheffield Wednesday F.C."],
  southampton: ["Southampton F.C."],
  "stoke-city": ["Stoke City F.C."],
  sunderland: ["Sunderland A.F.C.", "Sunderland F.C."],
  "swansea-city": ["Swansea City A.F.C.", "Swansea City F.C."],
  "swindon-town": ["Swindon Town F.C."],
  "tottenham-hotspur": ["Tottenham Hotspur F.C."],
  watford: ["Watford F.C."],
  "west-bromwich-albion": ["West Bromwich Albion F.C."],
  "west-ham-united": ["West Ham United F.C."],
  "wigan-athletic": ["Wigan Athletic F.C."],
  wimbledon: ["Wimbledon F.C."],
  "wolverhampton-wanderers": ["Wolverhampton Wanderers F.C."],
};

/** Wikipedia writes seasons with an en dash, and "1999–2000" at the century. */
export function wikiSeasonLabel(startYear: number): string {
  const end = startYear + 1;
  return `${startYear}–${end % 100 === 0 ? end : String(end % 100).padStart(2, "0")}`;
}

/** Candidate article titles for one club season, most likely first. */
export function seasonArticleTitles(slug: string, startYear: number): string[] {
  return (WIKI_CLUB_TITLES[slug] ?? []).map((t) => `${wikiSeasonLabel(startYear)} ${t} season`);
}

/** API URL returning the current wikitext of up to 50 pages, following redirects. */
export function wikiContentUrl(titles: readonly string[], rvcontinue?: string): string {
  const p = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    prop: "revisions",
    rvprop: "content|ids",
    rvslots: "main",
    redirects: "1",
    maxlag: "5",
    titles: [...titles].sort().join("|"),
  });
  if (rvcontinue) p.set("rvcontinue", rvcontinue);
  return `${WIKI_API}?${p}`;
}

/** API URL resolving up to 50 titles through redirects (no content). */
export function wikiResolveUrl(titles: readonly string[]): string {
  const p = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    redirects: "1",
    maxlag: "5",
    titles: [...titles].sort().join("|"),
  });
  return `${WIKI_API}?${p}`;
}

export interface WikiQueryResult {
  /** requested (normalized/redirected) title → final title, for every input title */
  finalTitle: Map<string, string>;
  /** final title → wikitext (only pages that exist and had content in this response) */
  content: Map<string, string>;
  missing: Set<string>;
  rvcontinue?: string;
}

/** True when the body is a usable API answer (not a maxlag/other error). */
export function isWikiApiOk(body: string): boolean {
  try {
    const j = JSON.parse(body) as { error?: unknown; query?: unknown };
    return !j.error && !!j.query;
  } catch {
    return false;
  }
}

export function parseWikiQuery(body: string, requested: readonly string[]): WikiQueryResult {
  type Page = { title: string; missing?: boolean; invalid?: boolean; revisions?: { slots: { main: { content: string } } }[] };
  type Map2 = { from: string; to: string };
  const j = JSON.parse(body) as {
    query: { pages?: Page[]; normalized?: Map2[]; redirects?: Map2[] };
    continue?: { rvcontinue?: string };
  };
  const step = (m: Map2[] | undefined) => new Map((m ?? []).map((x) => [x.from, x.to]));
  const normalized = step(j.query.normalized);
  const redirects = step(j.query.redirects);
  const finalTitle = new Map<string, string>();
  for (const t of requested) {
    let f = normalized.get(t) ?? t;
    for (let i = 0; i < 5 && redirects.has(f); i++) f = redirects.get(f)!;
    finalTitle.set(t, f);
  }
  const content = new Map<string, string>();
  const missing = new Set<string>();
  for (const p of j.query.pages ?? []) {
    if (p.missing || p.invalid) missing.add(p.title);
    else if (p.revisions?.[0]) content.set(p.title, p.revisions[0].slots.main.content);
  }
  return { finalTitle, content, missing, rvcontinue: j.continue?.rvcontinue };
}

// ---------------------------------------------------------------- parsing

export interface WikiGoal {
  /** Link target (article title) when linked, else the visible text. */
  player: string;
  linked: boolean;
  minute: number | null;
  addedTime: number | null;
  penalty: boolean;
  /** Own goal: the player belongs to the *other* team. */
  ownGoal: boolean;
}

export interface WikiMatch {
  layout: "footballbox" | "table";
  /** Opponent as written (link target or text). */
  opponent: string;
  /** YYYY-MM-DD when the date could be read. */
  date: string | null;
  /** null when the layout doesn't say (tables without a venue column). */
  clubIsHome: boolean | null;
  /** The two numbers of the result as written. */
  score: [number, number];
  /** For tables: the result may be written club-first or home-first. */
  scoreOrder: "home-away" | "club-first-or-home-away";
  /** Scorers for the club; for own goals the player is an opponent. */
  clubScorers: WikiGoal[];
  /** Footballbox only: the opponent's scorers. */
  oppScorers: WikiGoal[] | null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Read a match date from wikitext; the year may be missing (inferred from the season). */
export function parseWikiDate(text: string, seasonStartYear: number): string | null {
  const iso = (y: number, m: number, d: number) =>
    m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : null;
  const t = text.replace(/<ref[\s\S]*?(<\/ref>|\/>)/gi, " ");
  // Named parameters may come first: {{dts|format=dmy|2009|8|15}}
  const tpl = /\{\{\s*(?:start date|dts|date|birth date)\b[^}]*?\|\s*(\d{4})\s*\|\s*(\d{1,2})\s*\|\s*(\d{1,2})/i.exec(t);
  if (tpl) return iso(Number(tpl[1]), Number(tpl[2]), Number(tpl[3]));
  const isoText = /(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (isoText) return iso(Number(isoText[1]), Number(isoText[2]), Number(isoText[3]));
  const mon = String.raw`(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?`;
  const dm = new RegExp(String.raw`\b(\d{1,2})(?:st|nd|rd|th)?\s+${mon}(?:\s+(\d{4}))?`, "i").exec(t);
  const md = new RegExp(String.raw`\b${mon}\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?`, "i").exec(t);
  let day: number, month: number, year: number | undefined;
  if (dm) [day, month, year] = [Number(dm[1]), MONTHS.indexOf(dm[2]!.toLowerCase().slice(0, 3)) + 1, dm[3] ? Number(dm[3]) : undefined];
  else if (md) [day, month, year] = [Number(md[2]), MONTHS.indexOf(md[1]!.toLowerCase().slice(0, 3)) + 1, md[3] ? Number(md[3]) : undefined];
  else return null;
  return iso(year ?? (month >= 7 ? seasonStartYear : seasonStartYear + 1), month, day);
}

/** Remove refs, comments and formatting that get in the way of reading cells. */
export function stripNoise(s: string): string {
  return s
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<ref[^>]*\/>/gi, "")
    .replace(/<ref[\s\S]*?<\/ref>/gi, "")
    .replace(/\{\{\s*(?:efn|refn|sfn|nowrap begin|nowrap end)[^{}]*\}\}/gi, "")
    // External links: keep the visible text, drop the URL ("[http://x/BE53-94 2–2]" → "2–2").
    .replace(/\[https?:\/\/[^\s\]]*\s*([^\]]*)\]/gi, "$1")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/'''?/g, "");
}

/** "[[Target|Text]]" → Target (or the plain text when unlinked). */
export function firstLinkOrText(s: string): { name: string; linked: boolean } {
  const clean = stripNoise(s);
  const link = /\[\[([^|\]#]+)(?:#[^|\]]*)?(?:\|[^\]]*)?\]\]/.exec(clean);
  if (link) return { name: link[1]!.trim().replace(/_/g, " "), linked: true };
  const text = clean
    .replace(/\{\{\s*(?:fb|fbaicon|flagicon|fbicon)[^{}]*\}\}/gi, "")
    .replace(/\{\{[^{}]*\|([^{}|]+)\}\}/g, "$1")
    .replace(/<[^>]+>/g, "")
    .trim();
  return { name: text, linked: false };
}

/** Visible text of a cell: "[[Britannia Stadium|A]]" → "A". */
export function firstLinkOrTextDisplay(s: string): string {
  return stripNoise(s)
    .replace(/\[\[[^|\]]*\|([^\]]*)\]\]/g, "$1")
    .replace(/\[\[([^\]]*)\]\]/g, "$1")
    .replace(/<[^>]+>/g, "")
    .trim();
}

function parseMinute(s: string): { minute: number; addedTime: number | null } | null {
  const m = /^(\d{1,3})(?:\s*\+\s*(\d{1,2}))?\s*'?$/.exec(s.trim());
  return m ? { minute: Number(m[1]), addedTime: m[2] ? Number(m[2]) : null } : null;
}

/** "[[Mohamed Salah|Salah]] {{goal|23|pen.|67}}" lines → goals (footballbox goals1/goals2). */
export function parseGoalTemplates(s: string): WikiGoal[] {
  const goals: WikiGoal[] = [];
  for (const part of stripNoise(s).split(/<br\s*\/?>|\n/i)) {
    const tpls = [...part.matchAll(/\{\{\s*(goal|pengoal|penalty goal|og|own goal)\s*((?:\|[^{}]*)?)\}\}/gi)];
    if (!tpls.length) continue;
    // The name may come before or after the minutes (away sides are often right-aligned).
    const who = firstLinkOrText(part.replace(/{{[^{}]*}}/g, " "));
    if (!who.name) continue;
    for (const t of tpls) {
      const kind = t[1]!.toLowerCase();
      const params = t[2]!.split("|").slice(1).map((p) => p.trim());
      let found = false;
      params.forEach((p, i) => {
        const min = parseMinute(p);
        if (!min) return;
        found = true;
        const mod = (params[i + 1] ?? "").toLowerCase();
        goals.push({
          player: who.name,
          linked: who.linked,
          ...min,
          penalty: kind.startsWith("pen") || /^p(en|\.|$)/.test(mod),
          ownGoal: kind === "og" || kind === "own goal" || /^o\.?\s*g/.test(mod),
        });
      });
      if (!found) {
        goals.push({ player: who.name, linked: who.linked, minute: null, addedTime: null, penalty: kind.startsWith("pen"), ownGoal: kind === "og" || kind === "own goal" });
      }
    }
  }
  return goals;
}

/**
 * Results-table scorer cell: "[[Ian Wright (footballer)|Wright]] (2), [[Dennis Bergkamp|Bergkamp]] 23', 67', Smith (o.g.)".
 */
export function parseScorerCell(cell: string): WikiGoal[] {
  const goals: WikiGoal[] = [];
  const cleaned = stripNoise(cell).replace(/\{\{\s*(?:goal)\s*\|([^{}]*)\}\}/gi, (_m, p: string) => ` ${p.split("|").filter(Boolean).map((x) => `${x}'`).join(" ")} `);
  let last: { name: string; linked: boolean } | null = null;
  for (const raw of cleaned.split(/,(?![^(]*\))|<br\s*\/?>|\n/i)) {
    const part = raw.trim();
    if (!part || /^(none|—|–|-)$/i.test(part)) continue;
    const hasName = /[A-Za-zÀ-ž]{2,}/.test(part.replace(/\b(pen|pens|penalty|o\.?g\.?|own goal)\b/gi, ""));
    // Linked names are taken whole ("Ian Wright (footballer)"); plain text loses counts and minutes.
    const who: { name: string; linked: boolean } | null = !hasName
      ? last
      : /\[\[/.test(part)
        ? firstLinkOrText(part)
        : firstLinkOrText(part.replace(/\(.*?\)|\d+\s*(?:\+\s*\d+)?\s*'|\s\d+\s*$/g, ""));
    if (!who?.name) continue;
    last = who;
    const og = /o\.?\s*g\.?\b|own goal/i.test(part);
    const minutes = [...part.matchAll(/(\d{1,3})(?:\s*\+\s*(\d{1,2}))?\s*'/g)];
    const penCount = Number(/(\d+)\s*pens?\b/i.exec(part)?.[1] ?? (/\bpen/i.test(part) ? 1 : 0));
    if (minutes.length) {
      minutes.forEach((m, i) => goals.push({ player: who.name, linked: who.linked, minute: Number(m[1]), addedTime: m[2] ? Number(m[2]) : null, penalty: i < penCount, ownGoal: og }));
    } else {
      const n = Number(/\((\d+)/.exec(part)?.[1] ?? /\s(\d+)\s*$/.exec(part)?.[1] ?? 1);
      for (let i = 0; i < n; i++) goals.push({ player: who.name, linked: who.linked, minute: null, addedTime: null, penalty: i < penCount, ownGoal: og });
    }
  }
  return goals;
}

function field(box: string, name: string): string {
  const m = new RegExp(String.raw`\n\s*\|\s*${name}\s*=([\s\S]*?)(?=\n\s*\|\s*[a-z_0-9]+\s*=|\n\s*\}\}\s*$)`, "i").exec(box);
  return m ? m[1]!.trim() : "";
}

const SCORE_RE = /(\d{1,2})\s*[–—-]\s*(\d{1,2})/;

/** Every match in a club-season article, from footballboxes and results tables. */
export function parseClubSeasonArticle(
  wikitext: string,
  seasonStartYear: number,
  isClub: (name: string) => boolean,
): WikiMatch[] {
  const out: WikiMatch[] = [];
  const text = wikitext.replace(/<!--[\s\S]*?-->/g, "");

  // 1) Football boxes, and the older {{Fb match2}} (home/away/home-score/away-score).
  //    Any heading: the worker keeps only those matching a league fixture.
  for (const m of text.matchAll(/\{\{\s*(?:football ?box|fb match2)[^\n]*\n[\s\S]*?\n\s*\}\}/gi)) {
    const box = m[0];
    const get = (...names: string[]) => names.map((n) => field(box, n)).find(Boolean) ?? "";
    const score = SCORE_RE.exec(stripNoise(get("score")));
    if (!score) continue;
    const t1 = firstLinkOrText(get("team1", "home")).name;
    const t2 = firstLinkOrText(get("team2", "away")).name;
    const home = isClub(t1);
    const away = isClub(t2);
    if (home === away) continue; // neither (or both) is the club: not this club's match
    const g1 = parseGoalTemplates(get("goals1", "home-score"));
    const g2 = parseGoalTemplates(get("goals2", "away-score"));
    out.push({
      layout: "footballbox",
      opponent: home ? t2 : t1,
      date: parseWikiDate(field(box, "date"), seasonStartYear),
      clubIsHome: home,
      score: [Number(score[1]), Number(score[2])],
      scoreOrder: "home-away",
      clubScorers: home ? g1 : g2,
      oppScorers: home ? g2 : g1,
    });
  }

  // 2) Results tables with Opponent + Result columns.
  for (const tm of text.matchAll(/\{\|[\s\S]*?\n\|\}/g)) {
    const table = tm[0];
    const body = table.replace(/\n\|\}\s*$/, "");
    // Rows; within a row, data cells start with "|" and header cells with "!"
    // (a date is often a row header: '!scope="row"|{{dts|...}}').
    // (The first chunk can hold a header row written before any "|-"; its "{|" line is filtered out.)
    const rows = body.split(/\n\|-[^\n]*/).map((row) =>
      row
        .split("\n")
        .filter((l) => /^[|!]/.test(l) && !l.startsWith("|}") && !l.startsWith("|+"))
        .map((l) => ({ head: l.startsWith("!"), cells: l.slice(1).split(l.startsWith("!") ? /!!|\|\|/ : "||") })),
    );
    // Drop cell attributes: 'style="..." | value' / 'scope=col | value'.
    const clean = (c: string) => c.replace(/^\s*(?:[a-z-]+\s*=\s*(?:"[^"]*"|[^\s|]+)\s*)+\|(?!\|)/i, "").trim();
    const headerRow = rows.find((r) => r.length && r.every((l) => l.head));
    if (!headerRow) continue;
    const header = headerRow
      .flatMap((l) => l.cells)
      .map((h) => stripNoise(clean(h)).replace(/<br\s*\/?>.*/i, "").replace(/\[\[[^|\]]*\|([^\]]*)\]\]/g, "$1").trim().toLowerCase());
    const col = (re: RegExp) => header.findIndex((h) => re.test(h));
    const iDate = col(/date/);
    const iOpp = col(/opponent|opposition/);
    // Prefer a "Score" column (some tables also have a W/D/L "Result" column); never "Scorers".
    const iScore = col(/^score(?!r)/);
    const iRes = iScore >= 0 ? iScore : col(/^result/);
    const iSc = col(/scorer/);
    const iVenue = col(/^(venue|h\s*\/\s*a|ground)$/);
    if (iOpp < 0 || iRes < 0 || iSc < 0) continue;

    for (const row of rows) {
      if (row === headerRow || !row.some((l) => !l.head)) continue;
      const cells = row.flatMap((l) => l.cells).map(clean);
      const res = SCORE_RE.exec(stripNoise(cells[iRes] ?? ""));
      if (!res) continue;
      const venue = iVenue >= 0 ? firstLinkOrTextDisplay(cells[iVenue] ?? "").toLowerCase() : "";
      out.push({
        layout: "table",
        opponent: firstLinkOrText(cells[iOpp] ?? "").name,
        date: iDate >= 0 ? parseWikiDate(cells[iDate] ?? "", seasonStartYear) : null,
        clubIsHome: /^h(ome)?\b/.test(venue) ? true : /^a(way)?\b/.test(venue) ? false : null,
        score: [Number(res[1]), Number(res[2])],
        scoreOrder: "club-first-or-home-away",
        clubScorers: parseScorerCell(cells[iSc] ?? ""),
        oppScorers: null,
      });
    }
  }
  return out;
}
