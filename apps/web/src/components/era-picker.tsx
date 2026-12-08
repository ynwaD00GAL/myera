"use client";

import { useState } from "react";
import { CLUB_COLORS } from "@/lib/club-colors";
import type { ClubOption } from "@/lib/data";

export const inputClass = "rounded-md border border-foreground/20 bg-background px-3 py-2 disabled:opacity-50";
export const buttonClass =
  "justify-self-start rounded-md bg-club px-4 py-2 text-sm font-semibold text-club-ink disabled:opacity-40";

/**
 * Pick a club, then the season you started watching: any season from 1992-93, or
 * from the club's first Premier League season if that's later. Shows the club's colours,
 * which become the site's colours for signed-in users.
 */
export function ClubSeasonFields({
  clubs,
  seasons,
  initial,
  onClubChange,
}: {
  clubs: ClubOption[];
  /** All season labels, oldest first. */
  seasons: string[];
  initial?: { club?: string; from?: string } | null;
  onClubChange?: (club: string) => void;
}) {
  const [club, setClub] = useState(initial?.club ?? "");
  const first = clubs.find((c) => c.slug === club)?.seasons[0];
  const options = first ? seasons.slice(seasons.indexOf(first)) : [];
  const [from, setFrom] = useState(initial?.from ?? "");
  const fromValue = options.includes(from) ? from : (options[0] ?? "");
  const colors = CLUB_COLORS[club];

  return (
    <>
      <label className="grid gap-1.5">
        <span className="text-sm font-medium">Your club</span>
        <span className="flex items-center gap-2">
          <select
            name="club"
            required
            value={club}
            onChange={(e) => {
              setClub(e.target.value);
              onClubChange?.(e.target.value);
            }}
            className={`${inputClass} min-w-0 flex-1`}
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
          {colors && (
            <span
              aria-hidden
              title="Club colours"
              className="flex h-9 w-9 shrink-0 items-end overflow-hidden rounded-md border border-foreground/20"
              style={{ background: colors.primary }}
            >
              <span className="h-2 w-full" style={{ background: colors.accent }} />
            </span>
          )}
        </span>
      </label>
      <label className="grid gap-1.5">
        <span className="text-sm font-medium">The season you started watching</span>
        <select
          name="from"
          required
          disabled={!club}
          value={fromValue}
          onChange={(e) => setFrom(e.target.value)}
          className={inputClass}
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
    </>
  );
}

/** The club and start season on their own, saved by `action` (the no-account era picker). */
export function EraPicker({
  clubs,
  seasons,
  initial,
  action,
  submitLabel = "Show my era",
}: {
  clubs: ClubOption[];
  seasons: string[];
  initial?: { club: string; from: string } | null;
  action: (formData: FormData) => Promise<void>;
  submitLabel?: string;
}) {
  const [club, setClub] = useState(initial?.club ?? "");
  return (
    <form action={action} className="grid max-w-md gap-4">
      <ClubSeasonFields clubs={clubs} seasons={seasons} initial={initial} onClubChange={setClub} />
      <button type="submit" disabled={!club} className={buttonClass}>
        {submitLabel}
      </button>
    </form>
  );
}
