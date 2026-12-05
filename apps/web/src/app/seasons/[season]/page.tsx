import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LeagueTable } from "@/components/league-table";
import { Card, coverageNote, Note, Skeleton } from "@/components/ui";
import { getSeason, getTable, getTopAssisters, getTopScorers, relegationPlaces } from "@/lib/data";
import { SeasonHeader } from "./season-header";

export async function generateMetadata({ params }: PageProps<"/seasons/[season]">) {
  return { title: `Premier League ${(await params).season}` };
}

export default function SeasonPage({ params }: PageProps<"/seasons/[season]">) {
  return (
    <Suspense fallback={<Skeleton lines={20} />}>
      {params.then(({ season }) => (
        <SeasonContent label={season} />
      ))}
    </Suspense>
  );
}

async function SeasonContent({ label }: { label: string }) {
  const season = await getSeason(label);
  if (!season) notFound();
  const [table, scorers, assisters] = await Promise.all([getTable(season), getTopScorers(season), getTopAssisters(season, 10)]);
  return (
    <>
      <SeasonHeader season={season} tab="table" />
      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <Card title="Table">
          <LeagueTable rows={table} seasonLabel={season.label} relegated={relegationPlaces(season.startYear)} finished={season.status === "finished"} />
          <Note>Red: relegation places. Click a club for its results and squad.</Note>
        </Card>
        <Card title="Top scorers">
          {scorers.length === 0 ? (
            <p className="text-sm text-foreground/60">
              {season.status === "current" ? "Goal scorers for the current season aren't available yet." : "No goal scorer data for this season."}
            </p>
          ) : (
            <ol className="text-sm tabular-nums">
              {scorers.map((p, i) => (
                <li key={p.slug} className="flex items-baseline gap-2 border-b border-foreground/5 py-1.5">
                  <span className="w-6 text-right text-foreground/50">{i > 0 && scorers[i - 1]!.goals === p.goals ? "" : i + 1}</span>
                  <span className="flex-1">
                    <Link href={`/players/${p.slug}`} className="hover:underline">
                      {p.name}
                    </Link>
                    <span className="ml-1.5 text-xs text-foreground/50">
                      {p.clubs.map((c, j) => (
                        <span key={c.slug}>
                          {j > 0 && ", "}
                          <Link href={`/seasons/${season.label}/${c.slug}`} className="hover:underline">
                            {c.shortName}
                          </Link>
                        </span>
                      ))}
                    </span>
                  </span>
                  <span className="font-semibold">{p.goals}</span>
                  <span className="w-12 text-right text-xs text-foreground/50">{p.penalties ? `${p.penalties} pen` : ""}</span>
                </li>
              ))}
            </ol>
          )}
          {coverageNote(season.scorers, "Goal scorers") && <Note>{coverageNote(season.scorers, "Goal scorers")}</Note>}
        </Card>
      </div>
      {assisters.length > 0 && (
        <div className="mt-6 grid gap-6 lg:grid-cols-[3fr_2fr]">
          <div className="hidden lg:block" />
          <Card title="Most assists">
            <ol className="text-sm tabular-nums">
              {assisters.map((p, i) => (
                <li key={p.slug} className="flex items-baseline gap-2 border-b border-foreground/5 py-1.5">
                  <span className="w-6 text-right text-foreground/50">{i > 0 && assisters[i - 1]!.assists === p.assists ? "" : i + 1}</span>
                  <span className="flex-1">
                    <Link href={`/players/${p.slug}`} className="hover:underline">
                      {p.name}
                    </Link>
                    <span className="ml-1.5 text-xs text-foreground/50">{p.clubs.map((c) => c.shortName).join(", ")}</span>
                  </span>
                  <span className="font-semibold">{p.assists}</span>
                </li>
              ))}
            </ol>
            <Note>From ESPN match data{season.assists === "partial" ? "; some matches have no lineup, so totals may be a little low" : ""}.</Note>
          </Card>
        </div>
      )}
    </>
  );
}
