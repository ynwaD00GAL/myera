"use client";

import { useRouter } from "next/navigation";

/** Jump to another season, keeping the rest of the path (e.g. the same club or the matches page). */
export function SeasonPicker({ seasons, current, suffix = "" }: { seasons: string[]; current: string; suffix?: string }) {
  const router = useRouter();
  return (
    <label className="inline-flex items-center gap-2 text-sm">
      <span className="text-foreground/60">Season</span>
      <select
        value={current}
        onChange={(e) => router.push(`/seasons/${e.target.value}${suffix}`)}
        className="rounded border border-foreground/20 bg-background px-2 py-1"
      >
        {seasons.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
    </label>
  );
}
