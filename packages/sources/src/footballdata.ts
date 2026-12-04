/**
 * football-data.org v4, free tier (about 10 requests a minute): current-season
 * fixtures, results, live scores and standings. No goal events or lineups on this tier.
 *
 * The token goes in the X-Auth-Token header, never in a URL, so cached request keys
 * never contain it. The match *list* endpoint is the source of truth: the per-match
 * endpoint was seen returning stale data (Phase 0).
 */

export const FOOTBALL_DATA_API = "https://api.football-data.org/v4";
/** ≈ 8.5 requests a minute: under the free tier's 10. */
export const FOOTBALL_DATA_MIN_INTERVAL_MS = 7000;

export type FdStatus =
  | "SCHEDULED" | "TIMED" | "IN_PLAY" | "PAUSED" | "EXTRA_TIME" | "PENALTY_SHOOTOUT"
  | "FINISHED" | "SUSPENDED" | "POSTPONED" | "CANCELLED" | "AWARDED";

export interface FdTeam { id: number; name: string; shortName: string; tla: string }
export interface FdScorePair { home: number | null; away: number | null }
export interface FdMatch {
  id: number;
  utcDate: string;
  status: FdStatus;
  matchday: number | null;
  lastUpdated: string;
  homeTeam: FdTeam;
  awayTeam: FdTeam;
  score: { fullTime: FdScorePair; halfTime: FdScorePair };
  referees?: { name: string; type: string }[];
  season: { startDate: string; endDate: string; currentMatchday: number | null };
}
export interface FdStandingRow { position: number; team: FdTeam; playedGames: number; points: number; goalsFor: number; goalsAgainst: number }

export function fdMatchesUrl(range?: { from: string; to: string }): string {
  const q = range ? `?dateFrom=${range.from}&dateTo=${range.to}` : "";
  return `${FOOTBALL_DATA_API}/competitions/PL/matches${q}`;
}
export const fdStandingsUrl = () => `${FOOTBALL_DATA_API}/competitions/PL/standings`;

export function parseFdMatches(body: string): FdMatch[] {
  return (JSON.parse(body) as { matches?: FdMatch[] }).matches ?? [];
}
export function parseFdStandings(body: string): FdStandingRow[] {
  const j = JSON.parse(body) as { standings?: { type: string; table: FdStandingRow[] }[] };
  return j.standings?.find((s) => s.type === "TOTAL")?.table ?? [];
}
/** A usable answer: JSON without an error code. */
export function isFdOk(body: string): boolean {
  try {
    const j = JSON.parse(body) as { errorCode?: unknown; error?: unknown };
    return j.errorCode === undefined && j.error === undefined;
  } catch {
    return false;
  }
}

export type OurMatchStatus = "scheduled" | "live" | "finished" | "postponed" | "abandoned" | "cancelled";

export function mapFdStatus(s: FdStatus): OurMatchStatus {
  switch (s) {
    case "IN_PLAY": case "PAUSED": case "EXTRA_TIME": case "PENALTY_SHOOTOUT": return "live";
    case "FINISHED": case "AWARDED": return "finished";
    case "POSTPONED": return "postponed";
    case "SUSPENDED": return "abandoned";
    case "CANCELLED": return "cancelled";
    default: return "scheduled";
  }
}

/** The UK calendar date of a UTC kick-off (a 23:30 UTC kick-off in summer is the next UK day). */
export function ukDate(utc: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(utc));
}
