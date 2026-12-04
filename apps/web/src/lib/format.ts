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
