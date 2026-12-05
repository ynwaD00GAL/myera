const UK = "Europe/London";

/** "Sat 28 Nov 2026" from a YYYY-MM-DD date. */
export function formatDate(ymd: string, withYear = true): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: "UTC",
  }).format(d);
}

/** UK kick-off time, "15:00". */
export function formatKickoff(at: Date): string {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: UK }).format(at);
}

export const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

export function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${s}`;
}

/** Link to a match page: /seasons/2006-07/matches/liverpool-v-chelsea. */
export const matchHref = (seasonLabel: string, homeSlug: string, awaySlug: string) => `/seasons/${seasonLabel}/matches/${homeSlug}-v-${awaySlug}`;

/** Split "liverpool-v-chelsea" into its club slugs. */
export function parseMatchSlug(s: string): { home: string; away: string } | null {
  const i = s.indexOf("-v-");
  return i > 0 ? { home: s.slice(0, i), away: s.slice(i + 3) } : null;
}

/** 90+3 → "90+3'", 34 → "34'". */
export const formatMinute = (minute: number | null, added?: number | null) => (minute === null ? "" : `${minute}${added ? `+${added}` : ""}'`);
