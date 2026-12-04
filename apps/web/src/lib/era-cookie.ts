/** The visitor's saved era ("club-slug/1996-97"), kept in a cookie until accounts exist. */
export const ERA_COOKIE = "myera_era";

export function parseEraCookie(value: string | undefined): { club: string; from: string } | null {
  const m = value?.match(/^([a-z0-9-]+)\/(\d{4}-\d{2})$/);
  return m ? { club: m[1]!, from: m[2]! } : null;
}
