import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Card, Note, PageTitle, Skeleton } from "@/components/ui";
import { getPlayer, type Player, type PlayerSeason } from "@/lib/data";
import { formatDate, matchHref } from "@/lib/format";

export async function generateMetadata({ params }: PageProps<"/players/[slug]">) {
  const p = await getPlayer((await params).slug);
  return { title: p?.name ?? "Player" };
}

export default function PlayerPage({ params }: PageProps<"/players/[slug]">) {
  return (
    <Suspense fallback={<Skeleton lines={14} />}>
      {params.then(({ slug }) => (
        <PlayerContent slug={slug} />
      ))}
    </Suspense>
  );
}

const sumKnown = (rows: PlayerSeason[], f: (r: PlayerSeason) => number | null) => rows.reduce((n, r) => n + (f(r) ?? 0), 0);

function clubSummary(p: Player) {
  const byClub = new Map<string, { club: PlayerSeason["club"]; first: string; last: string; apps: number; goals: number }>();
  for (const s of p.seasons) {
    const c = byClub.get(s.club.slug) ?? { club: s.club, first: s.label, last: s.label, apps: 0, goals: 0 };
    c.last = s.label;
    c.apps += s.appearances ?? 0;
    c.goals += s.goals ?? 0;
    byClub.set(s.club.slug, c);
  }
  return [...byClub.values()];
}

async function PlayerContent({ slug }: { slug: string }) {
  const p = await getPlayer(slug);
  if (!p) notFound();
  const goals = sumKnown(p.seasons, (s) => s.goals);
  const pens = sumKnown(p.seasons, (s) => s.penaltyGoals);
  const apps = sumKnown(p.seasons, (s) => s.appearances);
  const appsMissing = p.seasons.some((s) => s.appearances === null);
  const goalsMayBeLow = p.seasons.some((s) => !s.scorersComplete);
  const minutes = sumKnown(p.seasons, (s) => s.minutes);
  const assists = sumKnown(p.seasons, (s) => s.assists);
  const assistsKnown = p.seasons.some((s) => s.assists !== null);
  const hatTricks = p.bigGames.filter((g) => g.goals >= 3).length;
  const clubs = clubSummary(p);
  const span = p.seasons.length ? `${p.seasons[0]!.label} – ${p.seasons.at(-1)!.label}` : "";

  return (
    <>
      <PageTitle sub={`Premier League · ${span} · ${clubs.map((c) => c.club.name).join(", ")}`}>{p.name}</PageTitle>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Goals" value={goals} sub={pens ? `${pens} penalties` : undefined} />
        <Stat label="Appearances" value={apps || "–"} sub={appsMissing ? "Some seasons missing" : undefined} />
        <Stat label="Minutes" value={minutes ? minutes.toLocaleString("en-GB") : "–"} sub={minutes && apps ? `${Math.round(minutes / apps)} per appearance` : undefined} />
        {assistsKnown && <Stat label="Assists" value={assists} sub={p.seasons.some((s) => s.assists === null) ? "Some seasons missing" : undefined} />}
        <Stat label="Seasons" value={new Set(p.seasons.map((s) => s.label)).size} />
        <Stat label="Hat-tricks" value={hatTricks} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <Card title="Season by season">
          <table className="w-full text-sm tabular-nums">
            <thead className="text-xs uppercase text-foreground/50">
              <tr className="border-b border-foreground/10">
                <th className="py-2 text-left font-medium">Season</th>
                <th className="py-2 text-left font-medium">Club</th>
                <th className="py-2 px-1 text-right font-medium" title="Appearances">Apps</th>
                <th className="hidden py-2 px-1 text-right font-medium sm:table-cell" title="Starts (+ substitute appearances)">Starts</th>
                <th className="hidden py-2 px-1 text-right font-medium md:table-cell" title="Minutes played">Mins</th>
                <th className="py-2 pl-2 text-right font-medium">Goals</th>
                {assistsKnown && <th className="py-2 pl-2 text-right font-medium" title="Assists">Ast</th>}
              </tr>
            </thead>
            <tbody>
              {p.seasons.map((s) => {
                const g = s.goals ?? (s.scorersComplete && s.appearances !== null ? 0 : null);
                return (
                  <tr key={`${s.label}-${s.club.slug}`} className="border-b border-foreground/5">
                    <td className="py-1.5">
                      <Link href={`/seasons/${s.label}`} className="hover:underline">
                        {s.label}
                      </Link>
                    </td>
                    <td className="py-1.5">
                      <Link href={`/seasons/${s.label}/${s.club.slug}`} className="hover:underline">
                        {s.club.shortName}
                      </Link>
                    </td>
                    <td className="py-1.5 px-1 text-right">{s.appearances ?? <span className="text-foreground/30">–</span>}</td>
                    <td className="hidden py-1.5 px-1 text-right text-foreground/60 sm:table-cell">
                      {s.starts !== null ? `${s.starts}${s.subAppearances ? ` (+${s.subAppearances})` : ""}` : ""}
                    </td>
                    <td className="hidden py-1.5 px-1 text-right text-foreground/60 md:table-cell">{s.minutes?.toLocaleString("en-GB") ?? ""}</td>
                    <td className="py-1.5 pl-2 text-right font-semibold">
                      {g ?? <span className="font-normal text-foreground/30">–</span>}
                      {!s.scorersComplete && s.goals !== null && <span className="font-normal text-foreground/50">*</span>}
                    </td>
                    {assistsKnown && <td className="py-1.5 pl-2 text-right">{s.assists ?? <span className="text-foreground/30">–</span>}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Note>
            League only. Starts (+ substitute appearances), minutes and assists where known (minutes from 2001-02, assists from 2002-03).
            {goalsMayBeLow && " * Goal scorers are incomplete for that season, so the count may be low."}
            {appsMissing && " – means no data for that club-season."}
          </Note>
        </Card>

        <div className="space-y-6">
          <Card title="Clubs">
            <ul className="text-sm tabular-nums">
              {clubs.map((c) => (
                <li key={c.club.slug} className="flex items-baseline gap-2 border-b border-foreground/5 py-1.5">
                  <span className="flex-1">
                    <span className="font-medium">{c.club.name}</span>
                    <span className="ml-1.5 text-xs text-foreground/50">{c.first === c.last ? c.first : `${c.first} – ${c.last}`}</span>
                  </span>
                  <span className="text-foreground/60">{c.apps || "–"} apps</span>
                  <span className="w-16 text-right font-semibold">{c.goals} goals</span>
                </li>
              ))}
            </ul>
          </Card>
          {p.bigGames.length > 0 && (
            <Card title="Most goals in a match">
              <ul className="text-sm tabular-nums">
                {p.bigGames.slice(0, 10).map((g) => (
                  <li key={`${g.date}-${g.opponent.slug}`} className="border-b border-foreground/5 py-1.5">
                    <div className="flex items-baseline gap-2">
                      <span className="w-20 font-semibold">{g.goals === 2 ? "2 goals" : g.goals === 3 ? "Hat-trick" : `${g.goals} goals`}</span>
                      <span className="flex-1 truncate">
                        {g.club.shortName}{" "}
                        <Link href={g.home ? matchHref(g.label, g.club.slug, g.opponent.slug) : matchHref(g.label, g.opponent.slug, g.club.slug)} className="hover:underline">
                          {g.for}–{g.against}
                        </Link>{" "}
                        {g.home ? "v" : "at"}{" "}
                        <Link href={`/seasons/${g.label}/${g.opponent.slug}`} className="hover:underline">
                          {g.opponent.shortName}
                        </Link>
                      </span>
                      <span className="text-xs text-foreground/50">{formatDate(g.date)}</span>
                    </div>
                    {g.minutes && <div className="pl-22 text-xs text-foreground/50">{g.minutes}</div>}
                  </li>
                ))}
              </ul>
              {p.bigGames.length > 10 && <Note>And {p.bigGames.length - 10} more games with two goals or more.</Note>}
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

function Stat({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="rounded-lg border border-foreground/10 p-3">
      <div className="text-xs text-foreground/60">{label}</div>
      <div className="text-2xl font-bold tabular-nums">{value}</div>
      {sub && <div className="text-xs text-foreground/50">{sub}</div>}
    </div>
  );
}
