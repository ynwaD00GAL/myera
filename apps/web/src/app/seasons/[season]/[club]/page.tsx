import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LeagueTable } from "@/components/league-table";
import { MatchList } from "@/components/match-list";
import { SeasonPicker } from "@/components/season-picker";
import { Card, Note, PageTitle, Skeleton } from "@/components/ui";
import { ordinal } from "@/lib/format";
import { getClubSeason, getClubSeasonLabels, getMatches, getSeason, getTable, relegationPlaces, type SquadRow } from "@/lib/data";

export default function ClubSeasonPage({ params }: PageProps<"/seasons/[season]/[club]">) {
  return (
    <Suspense fallback={<Skeleton lines={20} />}>
      {params.then(({ season, club }) => (
        <ClubContent label={season} clubSlug={club} />
      ))}
    </Suspense>
  );
}

async function ClubContent({ label, clubSlug }: { label: string; clubSlug: string }) {
  const season = await getSeason(label);
  if (!season) notFound();
  const club = await getClubSeason(season, clubSlug);
  if (!club) notFound();
  const [table, matches, clubSeasons] = await Promise.all([getTable(season), getMatches(season, club.slug), getClubSeasonLabels(club.slug)]);

  const row = table.find((r) => r.slug === club.slug);
  const i = table.findIndex((r) => r.slug === club.slug);
  const nearby = table.slice(Math.max(0, i - 3), i + 4);
  const results = matches.filter((m) => m.status === "finished" || m.status === "live");
  const fixtures = matches.filter((m) => m.status === "scheduled");
  // When the season's goal scorers are complete, a player with appearances but no goals scored 0.
  const goalsKnown = season.scorers === "full";

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle
          sub={
            row ? (
              <>
                {season.status === "finished" ? "Finished" : "Currently"} {ordinal(row.position)} · {row.won}W {row.drawn}D {row.lost}L · {row.points} pts ·{" "}
                <Link href={`/seasons/${season.label}`} className="hover:underline">
                  Premier League {season.label}
                </Link>
              </>
            ) : undefined
          }
        >
          {club.name} {season.label}
        </PageTitle>
        <SeasonPicker seasons={clubSeasons} current={season.label} suffix={`/${club.slug}`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="space-y-6">
          <Card title="Squad">
            {club.squad.length === 0 ? (
              <p className="text-sm text-foreground/60">No player stats for this club and season yet.</p>
            ) : (
              <SquadTable squad={club.squad} goalsKnown={goalsKnown} />
            )}
            <Note>
              League only. Apps = starts + substitute appearances.
              {season.playerStats !== "full" && " Appearances come from Wikipedia and are missing for some clubs and seasons."}
              {season.scorers === "partial" && " Some goal scorers are missing this season."}
            </Note>
          </Card>
          {fixtures.length > 0 && (
            <Card title="Fixtures">
              <MatchList matches={fixtures} seasonLabel={season.label} club={club.slug} />
            </Card>
          )}
          <Card title="Results">
            <MatchList matches={[...results].reverse()} seasonLabel={season.label} club={club.slug} />
          </Card>
        </div>
        <div>
          <Card title="Table">
            <LeagueTable rows={nearby} seasonLabel={season.label} relegated={relegationPlaces(season.startYear)} offset={Math.max(0, i - 3)} total={table.length} finished={season.status === "finished"} compact highlight={club.slug} />
            <div className="mt-2 text-right">
              <Link href={`/seasons/${season.label}`} className="text-sm text-foreground/60 hover:underline">
                Full table →
              </Link>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

function SquadTable({ squad, goalsKnown }: { squad: SquadRow[]; goalsKnown: boolean }) {
  const dash = <span className="text-foreground/30">–</span>;
  const hasMinutes = squad.some((p) => p.minutes !== null);
  const hasAssists = squad.some((p) => p.assists !== null);
  const hasCards = squad.some((p) => p.yellowCards !== null);
  return (
    <table className="w-full text-sm tabular-nums">
      <thead className="text-xs uppercase text-foreground/50">
        <tr className="border-b border-foreground/10">
          <th className="py-2 text-left font-medium">Player</th>
          <th className="py-2 px-1 text-right font-medium" title="Appearances">Apps</th>
          <th className="hidden py-2 px-1 text-right font-medium sm:table-cell" title="Starts">Starts</th>
          <th className="hidden py-2 px-1 text-right font-medium sm:table-cell" title="Substitute appearances">Sub</th>
          {hasMinutes && <th className="hidden py-2 px-1 text-right font-medium md:table-cell" title="Minutes played">Mins</th>}
          <th className="py-2 pl-2 text-right font-medium" title="Goals">Goals</th>
          {hasAssists && <th className="py-2 pl-2 text-right font-medium" title="Assists">Ast</th>}
          {hasCards && <th className="hidden py-2 pl-2 text-right font-medium sm:table-cell" title="Yellow / red cards">Cards</th>}
        </tr>
      </thead>
      <tbody>
        {squad.map((p) => {
          const goals = p.goals ?? (goalsKnown && p.appearances !== null ? 0 : null);
          return (
            <tr key={p.slug} className="border-b border-foreground/5">
              <td className="py-1.5">
                <Link href={`/players/${p.slug}`} className="hover:underline">
                  {p.name}
                </Link>
              </td>
              <td className="py-1.5 px-1 text-right">{p.appearances ?? dash}</td>
              <td className="hidden py-1.5 px-1 text-right sm:table-cell">{p.starts ?? dash}</td>
              <td className="hidden py-1.5 px-1 text-right sm:table-cell">{p.subAppearances ?? dash}</td>
              {hasMinutes && <td className="hidden py-1.5 px-1 text-right text-foreground/60 md:table-cell">{p.minutes?.toLocaleString("en-GB") ?? dash}</td>}
              <td className="py-1.5 pl-2 text-right font-semibold">
                {goals ?? dash}
                {p.penaltyGoals ? <span className="ml-1 text-xs font-normal text-foreground/50">({p.penaltyGoals}p)</span> : null}
              </td>
              {hasAssists && <td className="py-1.5 pl-2 text-right">{p.assists ?? dash}</td>}
              {hasCards && (
                <td className="hidden py-1.5 pl-2 text-right text-xs text-foreground/60 sm:table-cell" title={p.yellowCards !== null ? `${p.yellowCards} yellow, ${p.redCards ?? 0} red` : undefined}>
                  {p.yellowCards !== null ? `${p.yellowCards} / ${p.redCards ?? 0}` : dash}
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
