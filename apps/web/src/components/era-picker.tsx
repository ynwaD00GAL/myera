"use client";

import { useState } from "react";
import type { ClubOption } from "@/lib/data";

/**
 * Pick a club, then the season you started watching: any season from 1992-93, or
 * from the club's first Premier League season if that's later.
 */
export function EraPicker({
  clubs,
  seasons,
  initial,
  action,
}: {
  clubs: ClubOption[];
  /** All season labels, oldest first. */
  seasons: string[];
  initial?: { club: string; from: string } | null;
  action: (formData: FormData) => Promise<void>;
}) {
  const [club, setClub] = useState(initial?.club ?? "");
  const first = clubs.find((c) => c.slug === club)?.seasons[0];
  const options = first ? seasons.slice(seasons.indexOf(first)) : [];
  const [from, setFrom] = useState(initial?.from ?? "");
  const fromValue = options.includes(from) ? from : (options[0] ?? "");

  return (
    <form action={action} className="grid max-w-md gap-4">
      <label className="grid gap-1.5">
        <span className="text-sm font-medium">Your club</span>
        <select
          name="club"
          required
          value={club}
          onChange={(e) => setClub(e.target.value)}
          className="rounded-md border border-foreground/20 bg-background px-3 py-2"
        >
          <option value="" disabled>
            Choose a club…
          </option>
          {clubs.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1.5">
        <span className="text-sm font-medium">The season you started watching</span>
        <select
          name="from"
          required
          disabled={!club}
          value={fromValue}
          onChange={(e) => setFrom(e.target.value)}
          className="rounded-md border border-foreground/20 bg-background px-3 py-2 disabled:opacity-50"
        >
          {options.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        {first && first !== seasons[0] && (
          <span className="text-xs text-foreground/50">Their first Premier League season was {first}.</span>
        )}
      </label>
      <button
        type="submit"
        disabled={!club}
        className="justify-self-start rounded-md bg-foreground px-4 py-2 text-sm font-semibold text-background disabled:opacity-40"
      >
        Show my era
      </button>
    </form>
  );
}
