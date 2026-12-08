import Link from "next/link";
import type { TableRow } from "@/lib/data";
import { signed } from "@/lib/format";

/**
 * A league table. `compact` drops the W/D/L and goals columns. For an excerpt of a
 * table, pass `offset` (index of the first row) and `total` (full table length) so
 * the relegation line lands in the right place.
 */
export function LeagueTable({
  rows,
  seasonLabel,
  relegated,
  finished,
  compact = false,
  highlight,
  offset = 0,
  total,
}: {
  rows: TableRow[];
  seasonLabel: string;
  relegated: number;
  finished: boolean;
  compact?: boolean;
  highlight?: string;
  offset?: number;
  total?: number;
}) {
  const cutoff = (total ?? rows.length) - relegated - offset;
  return (
    <table className="w-full text-sm tabular-nums">
      <thead className="text-xs uppercase text-foreground/50">
        <tr className="border-b border-foreground/10">
          <th className="py-2 pr-2 text-right font-medium w-8">#</th>
          <th className="py-2 text-left font-medium">Club</th>
          <th className="py-2 px-1 text-right font-medium" title="Played">P</th>
          {!compact && (
            <>
              <th className="py-2 px-1 text-right font-medium" title="Won">W</th>
              <th className="py-2 px-1 text-right font-medium" title="Drawn">D</th>
              <th className="py-2 px-1 text-right font-medium" title="Lost">L</th>
              <th className="py-2 px-1 text-right font-medium hidden sm:table-cell" title="Goals for">GF</th>
              <th className="py-2 px-1 text-right font-medium hidden sm:table-cell" title="Goals against">GA</th>
            </>
          )}
          <th className="py-2 px-1 text-right font-medium" title="Goal difference">GD</th>
          <th className="py-2 pl-2 text-right font-medium" title="Points">Pts</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => {
          const champion = finished && r.position === 1;
          const down = i >= cutoff;
          return (
            <tr
              key={r.slug}
              className={[
                "border-b border-foreground/5",
                i === cutoff ? "border-t border-t-red-500/40" : "",
                r.slug === highlight ? "bg-club/10 font-semibold shadow-[inset_3px_0_0_var(--club)]" : "",
              ].join(" ")}
            >
              <td className={`py-1.5 pr-2 text-right ${down ? "text-red-600 dark:text-red-400" : "text-foreground/60"}`}>{r.position}</td>
              <td className="py-1.5">
                <Link href={`/seasons/${seasonLabel}/${r.slug}`} className="hover:underline">
                  {compact ? r.shortName : r.name}
                </Link>
                {champion && <span className="ml-1.5 text-xs text-amber-600 dark:text-amber-400" title="Champions">★</span>}
                {r.pointsAdjustment !== 0 && (
                  <span className="ml-1.5 text-xs text-red-600 dark:text-red-400" title={`${r.pointsAdjustment} points deducted`}>
                    ({r.pointsAdjustment})
                  </span>
                )}
              </td>
              <td className="py-1.5 px-1 text-right">{r.played}</td>
              {!compact && (
                <>
                  <td className="py-1.5 px-1 text-right">{r.won}</td>
                  <td className="py-1.5 px-1 text-right">{r.drawn}</td>
                  <td className="py-1.5 px-1 text-right">{r.lost}</td>
                  <td className="py-1.5 px-1 text-right hidden sm:table-cell">{r.goalsFor}</td>
                  <td className="py-1.5 px-1 text-right hidden sm:table-cell">{r.goalsAgainst}</td>
                </>
              )}
              <td className="py-1.5 px-1 text-right">{signed(r.goalsFor - r.goalsAgainst)}</td>
              <td className="py-1.5 pl-2 text-right font-semibold">{r.points}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
