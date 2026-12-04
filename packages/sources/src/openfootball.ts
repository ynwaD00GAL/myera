/**
 * openfootball (CC0 / public domain): Premier League results in "Football.TXT"
 * files at github.com/openfootball/england. Used for finished seasons only; it
 * lags the current season by weeks.
 *
 * Handles both line styles seen in the repo:
 *   A) "20:00  Manchester United FC    v Fulham FC     1-0 (0-0)"
 *   B) "  Everton       0-1 Fulham"            (rsssf-converted files)
 * Date lines: "Fri Aug 16 2024", "Sat Aug 17", "Aug 11"; the year is inferred.
 */

export const OPENFOOTBALL_RAW = "https://raw.githubusercontent.com/openfootball/england/master";

export interface OpenfootballMatch {
  /** YYYY-MM-DD */
  date: string | null;
  home: string;
  away: string;
  /** null = not played yet */
  score: [number, number] | null;
  halfTime: [number, number] | null;
}

export function seasonLabel(startYear: number): string {
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}

/** Folder for a season: archive/1990s/1992-93 before 2000, plain 2000-01 after. */
export function openfootballSeasonUrl(startYear: number, file = "1-premierleague.txt"): string {
  const label = seasonLabel(startYear);
  const dir = startYear < 2000 ? `archive/${Math.floor(startYear / 10) * 10}s/${label}` : label;
  return `${OPENFOOTBALL_RAW}/${dir}/${file}`;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

const DATE_RE =
  /^\s*(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\w*\.?\s+)?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*\.?\s+(\d{1,2})(?:\s+(\d{4}))?\s*$/i;
const TIME = String.raw`(?:\d{1,2}[.:]\d{2}\s+)?`;
const STYLE_A = new RegExp(
  String.raw`^\s*${TIME}(.+?)\s+v\s+(.+?)(?:\s+(\d+)-(\d+)(?:\s*\((\d+)-(\d+)\))?)?\s*$`,
);
const STYLE_B = new RegExp(String.raw`^\s*${TIME}(.+?)\s+(\d+)-(\d+)(?:\s*\((\d+)-(\d+)\))?\s+(.+?)\s*$`);

const pair = (a: string | undefined, b: string | undefined): [number, number] | null =>
  a != null && b != null ? [Number(a), Number(b)] : null;

export function parseOpenfootball(text: string, seasonStartYear: number): OpenfootballMatch[] {
  const cleaned = text.replace(/<!--[\s\S]*?-->/g, "");
  const out: OpenfootballMatch[] = [];
  let date: string | null = null;

  for (const raw of cleaned.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trimEnd();
    if (!line.trim() || /^\s*[=▪»]/.test(line) || /^\s*(Matchday|Round|Group)\b/i.test(line)) continue;

    const d = DATE_RE.exec(line);
    if (d) {
      const month = MONTHS[d[1]!.toLowerCase().slice(0, 3)]!;
      let year = d[3] ? Number(d[3]) : month >= 7 ? seasonStartYear : seasonStartYear + 1;
      const fmt = (y: number) => `${y}-${String(month).padStart(2, "0")}-${d[2]!.padStart(2, "0")}`;
      // Files are in date order: a yearless date that would jump back months is in the
      // next year (e.g. the July 2020 restart of 2019-20).
      if (!d[3] && date && Date.parse(fmt(year)) < Date.parse(date) - 60 * 86_400_000) year++;
      date = fmt(year);
      continue;
    }

    const a = STYLE_A.exec(line);
    if (a) {
      out.push({ date, home: a[1]!.trim(), away: a[2]!.trim(), score: pair(a[3], a[4]), halfTime: pair(a[5], a[6]) });
      continue;
    }
    const b = STYLE_B.exec(line);
    if (b) {
      out.push({ date, home: b[1]!.trim(), away: b[6]!.trim(), score: pair(b[2], b[3]), halfTime: pair(b[4], b[5]) });
    }
  }
  return out;
}
