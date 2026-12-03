// Minimal parser for openfootball "Football.TXT" league files (spike quality).
// Handles both styles seen in the repo:
//   A)  "20:00  Manchester United FC    v Fulham FC     1-0 (0-0)"
//   B)  "  Everton       0-1 Fulham"            (rsssf-converted files)
// Dates: "Fri Aug 16 2024", "Sat Aug 17", "Aug 11". Year is inferred from the season.

export interface TxtMatch {
  date: string | null; // YYYY-MM-DD
  home: string;
  away: string;
  ft: [number, number] | null; // null = not played yet
  ht: [number, number] | null;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

const DATE_RE = /^\s*(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\w*\.?\s+)?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*\.?\s+(\d{1,2})(?:\s+(\d{4}))?\s*$/i;
const TIME = String.raw`(?:\d{1,2}[.:]\d{2}\s+)?`;
const STYLE_A = new RegExp(String.raw`^\s*${TIME}(.+?)\s+v\s+(.+?)(?:\s+(\d+)-(\d+)(?:\s*\((\d+)-(\d+)\))?)?\s*$`);
const STYLE_B = new RegExp(String.raw`^\s*${TIME}(.+?)\s+(\d+)-(\d+)(?:\s*\((\d+)-(\d+)\))?\s+(.+?)\s*$`);

export function parseFootballTxt(text: string, seasonStartYear: number): TxtMatch[] {
  const cleaned = text.replace(/<!--[\s\S]*?-->/g, "");
  const out: TxtMatch[] = [];
  let date: string | null = null;

  for (const raw of cleaned.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trimEnd();
    if (!line.trim() || /^\s*[=▪»]/.test(line) || /^\s*(Matchday|Round|Group)\b/i.test(line)) continue;

    const d = line.match(DATE_RE);
    if (d) {
      const month = MONTHS[d[1].toLowerCase().slice(0, 3)];
      const year = d[3] ? Number(d[3]) : month >= 7 ? seasonStartYear : seasonStartYear + 1;
      date = `${year}-${String(month).padStart(2, "0")}-${d[2].padStart(2, "0")}`;
      continue;
    }

    const a = line.match(STYLE_A);
    if (a) {
      out.push({
        date, home: a[1].trim(), away: a[2].trim(),
        ft: a[3] != null ? [Number(a[3]), Number(a[4])] : null,
        ht: a[5] != null ? [Number(a[5]), Number(a[6])] : null,
      });
      continue;
    }
    const b = line.match(STYLE_B);
    if (b) {
      out.push({
        date, home: b[1].trim(), away: b[6].trim(),
        ft: [Number(b[2]), Number(b[3])],
        ht: b[4] != null ? [Number(b[4]), Number(b[5])] : null,
      });
    }
  }
  return out;
}
