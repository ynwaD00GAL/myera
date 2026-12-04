import { seasonLabel } from "@myera/sources";

export const FIRST_PL_SEASON = 1992;

/** Premier League seasons start in August; from July we count the new season. */
export function currentSeasonStartYear(now = new Date()): number {
  return now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
}

/** 22 clubs until 1994-95, 20 since 1995-96. */
export function expectedTeamCount(startYear: number): number {
  return startYear <= 1994 ? 22 : 20;
}

export { seasonLabel };
