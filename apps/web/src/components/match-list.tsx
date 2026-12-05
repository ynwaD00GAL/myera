import Link from "next/link";
import type { MatchRow } from "@/lib/data";
import { formatDate, formatKickoff, matchHref } from "@/lib/format";

function Score({ m }: { m: MatchRow }) {
  if (m.status === "finished" || m.status === "live") {
    return (
      <span className={`inline-block min-w-14 rounded px-1.5 py-0.5 text-center font-semibold ${m.status === "live" ? "bg-red-600 text-white" : "bg-foreground/10"}`}>
        {m.homeScore}–{m.awayScore}
      </span>
    );
  }
  const label = m.status === "scheduled" ? (m.kickoffAt ? formatKickoff(m.kickoffAt) : "TBC") : m.status === "postponed" ? "P–P" : m.status === "abandoned" ? "A–A" : "Off";
  return <span className="inline-block min-w-14 px-1.5 py-0.5 text-center text-foreground/60">{label}</span>;
}

/** Matches grouped by date. With `club`, rows show W/D/L from that club's side. */
export function MatchList({ matches, seasonLabel, club }: { matches: MatchRow[]; seasonLabel: string; club?: string }) {
  const byDate = new Map<string, MatchRow[]>();
  for (const m of matches) byDate.set(m.date, [...(byDate.get(m.date) ?? []), m]);
  return (
    <div className="space-y-4">
      {[...byDate].map(([date, ms]) => (
        <section key={date}>
          <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-foreground/50">
            {formatDate(date)}
            {ms[0]?.matchday ? ` · Matchday ${ms[0].matchday}` : ""}
          </h3>
          <ul>
            {ms.map((m) => (
              <li key={m.id} className="grid grid-cols-[1fr_auto_1fr_1.5rem] items-center gap-2 border-b border-foreground/5 py-1.5 text-sm tabular-nums">
                <Link href={`/seasons/${seasonLabel}/${m.home.slug}`} className={`truncate text-right hover:underline ${m.home.slug === club ? "font-semibold" : ""}`}>
                  {m.home.shortName}
                </Link>
                <Link href={matchHref(seasonLabel, m.home.slug, m.away.slug)} className="rounded text-center hover:ring-1 hover:ring-foreground/30" aria-label={`${m.home.name} ${m.homeScore ?? ""}${m.status === "finished" || m.status === "live" ? "–" : " v "}${m.awayScore ?? ""} ${m.away.name}${m.status === "live" ? " (live)" : ""}, match details`}>
                  <Score m={m} />
                </Link>
                <Link href={`/seasons/${seasonLabel}/${m.away.slug}`} className={`truncate hover:underline ${m.away.slug === club ? "font-semibold" : ""}`}>
                  {m.away.shortName}
                </Link>
                <ResultBadge m={m} club={club} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function ResultBadge({ m, club }: { m: MatchRow; club?: string }) {
  if (!club || m.status !== "finished" || m.homeScore === null || m.awayScore === null) return <span />;
  const [us, them] = m.home.slug === club ? [m.homeScore, m.awayScore] : [m.awayScore, m.homeScore];
  const r = us > them ? "W" : us < them ? "L" : "D";
  const color = r === "W" ? "bg-green-600" : r === "L" ? "bg-red-600" : "bg-foreground/40";
  return <span className={`rounded text-center text-xs font-bold text-white ${color}`} title={r === "W" ? "Won" : r === "L" ? "Lost" : "Drawn"}>{r}</span>;
}
