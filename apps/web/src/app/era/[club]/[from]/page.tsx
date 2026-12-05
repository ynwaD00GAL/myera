import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PositionChart } from "@/components/position-chart";
import { Card, Note, PageTitle, Skeleton } from "@/components/ui";
import { getEra, relegationPlaces, type Era, type EraMatch, type EraPlayer } from "@/lib/data";
import { ERA_COOKIE, parseEraCookie } from "@/lib/era-cookie";
import { formatDate, matchHref, ordinal, signed } from "@/lib/format";
import { saveEra } from "../../actions";

export default function EraDashboard({ params }: PageProps<"/era/[club]/[from]">) {
  return (
    <Suspense fallback={<Skeleton lines={16} />}>
      {params.then(({ club, from }) => (
        <Dashboard clubSlug={club} from={from} />
      ))}
    </Suspense>
  );
}

function summarise(era: Era) {
  const inLeague = era.seasons.filter((s) => s.row);
  const finished = inLeague.filter((s) => s.status === "finished");
  const sum = (f: (r: NonNullable<Era["seasons"][number]["row"]>) => number) => inLeague.reduce((n, s) => n + f(s.row!), 0);
  const played = sum((r) => r.played);
  const won = sum((r) => r.won);
  const rank = (s: (typeof finished)[number]) => s.row!.position * 1000 - s.row!.points / Math.max(1, s.row!.played);
  const byRank = [...finished].sort((a, b) => rank(a) - rank(b));
  return {
    seasons: era.seasons.length,
    inLeague: inLeague.length,
    titles: finished.filter((s) => s.row!.position === 1),
    top4: finished.filter((s) => s.row!.position <= 4).length,
    relegations: finished.filter((s) => s.row!.position > s.clubs - relegationPlaces(s.startYear)).length,
    avgFinish: finished.length ? finished.reduce((n, s) => n + s.row!.position, 0) / finished.length : null,
    played,
    won,
    drawn: sum((r) => r.drawn),
    lost: sum((r) => r.lost),
    goalsFor: sum((r) => r.goalsFor),
    goalsAgainst: sum((r) => r.goalsAgainst),
    points: sum((r) => r.points),
    winPct: played ? Math.round((won / played) * 100) : 0,
    best: byRank[0],
    worst: byRank.at(-1),
  };
}

async function Dashboard({ clubSlug, from }: { clubSlug: string; from: string }) {
  const era = await getEra(clubSlug, from);
  if (!era) notFound();
  const saved = parseEraCookie((await cookies()).get(ERA_COOKIE)?.value);
  const isSaved = saved?.club === era.club.slug && saved.from === era.from;
  const t = summarise(era);

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle sub={`${t.inLeague} Premier League season${t.inLeague === 1 ? "" : "s"} since ${era.from}${t.inLeague < t.seasons ? ` (${t.seasons - t.inLeague} outside it)` : ""}`}>
          {era.club.name} since {era.from}
        </PageTitle>
        <div className="flex items-center gap-3 text-sm">
          {isSaved ? (
            <span className="text-foreground/60">✓ Your era</span>
          ) : (
            <form action={saveEra}>
              <input type="hidden" name="club" value={era.club.slug} />
              <input type="hidden" name="from" value={era.from} />
              <button className="rounded-md bg-foreground px-3 py-1.5 font-semibold text-background">Make this my era</button>
            </form>
          )}
          <Link href="/era" className="text-foreground/60 hover:underline">
            Change
          </Link>
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Titles" value={t.titles.length} sub={t.titles.map((s) => s.label).join(", ") || undefined} />
        <Stat label="Top-four finishes" value={t.top4} />
        <Stat label="Average finish" value={t.avgFinish ? t.avgFinish.toFixed(1) : "–"} sub={t.relegations ? `${t.relegations} relegation${t.relegations > 1 ? "s" : ""}` : "Never relegated"} />
        <Stat label="Win rate" value={`${t.winPct}%`} sub={`${t.won}W ${t.drawn}D ${t.lost}L`} />
      </div>

      <div className="space-y-6">
        <Card title="Finishing position by season">
          <PositionChart
            data={era.seasons.map((s) => ({
              label: s.label,
              position: s.row?.position ?? null,
              clubs: s.clubs,
              relegated: relegationPlaces(s.startYear),
              points: s.row?.points ?? null,
              record: s.row ? `${s.row.won}W ${s.row.drawn}D ${s.row.lost}L` : null,
              current: s.status === "current",
            }))}
          />
          <Note>Gold: title. Shaded: relegation zone. Gaps: seasons outside the Premier League.</Note>
        </Card>

        <div className="grid gap-6 md:grid-cols-2">
          <Card title="Since you started watching">
            <dl className="grid grid-cols-3 gap-y-3 text-sm tabular-nums">
              <Fact label="Played" value={t.played} />
              <Fact label="Points" value={t.points} />
              <Fact label="Goal difference" value={signed(t.goalsFor - t.goalsAgainst)} />
              <Fact label="Goals for" value={t.goalsFor} />
              <Fact label="Goals against" value={t.goalsAgainst} />
              <Fact label="Points per game" value={t.played ? (t.points / t.played).toFixed(2) : "–"} />
            </dl>
            {(t.best || t.worst) && (
              <div className="mt-4 space-y-1 border-t border-foreground/10 pt-3 text-sm">
                {t.best && (
                  <p>
                    Best:{" "}
                    <Link href={`/seasons/${t.best.label}/${era.club.slug}`} className="font-semibold hover:underline">
                      {t.best.label}
                    </Link>{" "}
                    <span className="text-foreground/60">
                      ({ordinal(t.best.row!.position)}, {t.best.row!.points} pts)
                    </span>
                  </p>
                )}
                {t.worst && t.worst !== t.best && (
                  <p>
                    Worst:{" "}
                    <Link href={`/seasons/${t.worst.label}/${era.club.slug}`} className="font-semibold hover:underline">
                      {t.worst.label}
                    </Link>{" "}
                    <span className="text-foreground/60">
                      ({ordinal(t.worst.row!.position)}, {t.worst.row!.points} pts)
                    </span>
                  </p>
                )}
              </div>
            )}
          </Card>
          <Card title="Biggest wins and worst defeats">
            <MatchExtremes title="Wins" matches={era.biggestWins} club={era.club.slug} />
            <div className="mt-4">
              <MatchExtremes title="Defeats" matches={era.worstDefeats} club={era.club.slug} />
            </div>
          </Card>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <Card title="Top scorers">
            <PlayerList players={era.topScorers} unit="goals" />
            {era.scorersPartial && <Note>Some seasons have incomplete goal scorers, so totals may be low.</Note>}
          </Card>
          <Card title="Most appearances">
            <PlayerList players={era.mostAppearances} unit="apps" />
            {era.appearancesPartial && <Note>Appearances are missing for some seasons, so totals may be low.</Note>}
          </Card>
        </div>

        <Card title="Season by season">
          <SeasonTable era={era} />
        </Card>
      </div>
    </>
  );
}

function Stat({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="rounded-lg border border-foreground/10 p-3">
      <div className="text-xs text-foreground/60">{label}</div>
      <div className="text-2xl font-bold tabular-nums">{value}</div>
      {sub && <div className="truncate text-xs text-foreground/50" title={sub}>{sub}</div>}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <dt className="text-xs text-foreground/60">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}

function MatchExtremes({ title, matches, club }: { title: string; matches: EraMatch[]; club: string }) {
  if (!matches.length) return null;
  return (
    <>
      <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-foreground/50">{title}</h3>
      <ul className="text-sm tabular-nums">
        {matches.map((m) => (
          <li key={`${m.date}-${m.opponent.slug}`} className="flex items-baseline gap-2 border-b border-foreground/5 py-1">
            <Link href={m.home ? matchHref(m.label, club, m.opponent.slug) : matchHref(m.label, m.opponent.slug, club)} className="w-10 font-semibold hover:underline">
              {m.for}–{m.against}
            </Link>
            <span className="flex-1 truncate">
              {m.home ? "v" : "at"}{" "}
              <Link href={`/seasons/${m.label}/${m.opponent.slug}`} className="hover:underline">
                {m.opponent.name}
              </Link>
            </span>
            <Link href={`/seasons/${m.label}/${club}`} className="text-xs text-foreground/50 hover:underline">
              {formatDate(m.date)}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

function PlayerList({ players, unit }: { players: EraPlayer[]; unit: string }) {
  if (!players.length) return <p className="text-sm text-foreground/60">No data for this era yet.</p>;
  return (
    <ol className="text-sm tabular-nums">
      {players.map((p, i) => (
        <li key={p.slug} className="flex items-baseline gap-2 border-b border-foreground/5 py-1.5">
          <span className="w-5 text-right text-foreground/50">{i > 0 && players[i - 1]!.value === p.value ? "" : i + 1}</span>
          <span className="flex-1">
            <Link href={`/players/${p.slug}`} className="hover:underline">
              {p.name}
            </Link>
            <span className="ml-1.5 text-xs text-foreground/50">
              {p.first === p.last ? p.first : `${p.first.slice(0, 4)}–${p.last.slice(0, 2)}${p.last.slice(5)}`}
            </span>
          </span>
          <span className="font-semibold">{p.value}</span>
          <span className="w-9 text-xs text-foreground/50">{unit}</span>
        </li>
      ))}
    </ol>
  );
}

function SeasonTable({ era }: { era: Era }) {
  return (
    <table className="w-full text-sm tabular-nums">
      <thead className="text-xs uppercase text-foreground/50">
        <tr className="border-b border-foreground/10">
          <th className="py-2 text-left font-medium">Season</th>
          <th className="py-2 px-1 text-right font-medium">Pos</th>
          <th className="hidden py-2 px-1 text-right font-medium sm:table-cell">W</th>
          <th className="hidden py-2 px-1 text-right font-medium sm:table-cell">D</th>
          <th className="hidden py-2 px-1 text-right font-medium sm:table-cell">L</th>
          <th className="py-2 px-1 text-right font-medium">GD</th>
          <th className="py-2 px-1 text-right font-medium">Pts</th>
          <th className="py-2 pl-4 text-left font-medium">Top scorer</th>
        </tr>
      </thead>
      <tbody>
        {[...era.seasons].reverse().map((s) => {
          const r = s.row;
          if (!r)
            return (
              <tr key={s.label} className="border-b border-foreground/5 text-foreground/40">
                <td className="py-1.5">{s.label}</td>
                <td colSpan={7} className="py-1.5 px-1">
                  Not in the Premier League
                </td>
              </tr>
            );
          const down = s.status === "finished" && r.position > s.clubs - relegationPlaces(s.startYear);
          return (
            <tr key={s.label} className="border-b border-foreground/5">
              <td className="py-1.5">
                <Link href={`/seasons/${s.label}/${era.club.slug}`} className="hover:underline">
                  {s.label}
                </Link>
                {s.status === "current" && <span className="ml-1 text-xs text-foreground/50">(now)</span>}
              </td>
              <td className={`py-1.5 px-1 text-right font-semibold ${down ? "text-red-600 dark:text-red-400" : ""}`}>
                {r.position}
                {r.position === 1 && s.status === "finished" && <span className="ml-0.5 text-amber-600 dark:text-amber-400">★</span>}
              </td>
              <td className="hidden py-1.5 px-1 text-right sm:table-cell">{r.won}</td>
              <td className="hidden py-1.5 px-1 text-right sm:table-cell">{r.drawn}</td>
              <td className="hidden py-1.5 px-1 text-right sm:table-cell">{r.lost}</td>
              <td className="py-1.5 px-1 text-right">{signed(r.goalsFor - r.goalsAgainst)}</td>
              <td className="py-1.5 px-1 text-right">{r.points}</td>
              <td className="truncate py-1.5 pl-4">
                {s.topScorer ? (
                  <>
                    {s.topScorer.name} <span className="text-foreground/50">({s.topScorer.goals}{s.scorersComplete ? "" : "*"})</span>
                  </>
                ) : (
                  <span className="text-foreground/30">–</span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
