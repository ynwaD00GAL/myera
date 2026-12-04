import { connection } from "next/server";
import { Suspense } from "react";
import { LeagueTable } from "@/components/league-table";
import { MatchList } from "@/components/match-list";
import { Card, MoreLink, PageTitle, Skeleton } from "@/components/ui";
import { getCurrentSeason, getMatches, getTable, relegationPlaces } from "@/lib/data";

export default function Home() {
  return (
    <Suspense fallback={<Skeleton lines={12} />}>
      <CurrentSeason />
    </Suspense>
  );
}

async function CurrentSeason() {
  await connection(); // read the database per request, never at build time
  const season = await getCurrentSeason();
  if (!season) return <PageTitle sub="The worker hasn't loaded any seasons yet.">MyEra</PageTitle>;

  const [table, matches] = await Promise.all([getTable(season), getMatches(season)]);
  const played = matches.filter((m) => m.status === "finished" || m.status === "live");
  const upcoming = matches.filter((m) => m.status === "scheduled");
  const latestDates = [...new Set(played.map((m) => m.date))].slice(-2);
  const nextDates = [...new Set(upcoming.map((m) => m.date))].slice(0, 2);
  const live = matches.some((m) => m.status === "live");

  return (
    <>
      <PageTitle sub={live ? "Matches in play: scores update every couple of minutes." : undefined}>
        Premier League {season.label}
      </PageTitle>
      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <Card title="Table" action={<MoreLink href={`/seasons/${season.label}`}>Full table</MoreLink>}>
          <LeagueTable rows={table} seasonLabel={season.label} relegated={relegationPlaces(season.startYear)} finished={false} />
        </Card>
        <div className="space-y-6">
          <Card title={live ? "Live and latest" : "Latest results"} action={<MoreLink href={`/seasons/${season.label}/matches`}>All matches</MoreLink>}>
            <MatchList matches={played.filter((m) => latestDates.includes(m.date))} seasonLabel={season.label} />
          </Card>
          {nextDates.length > 0 && (
            <Card title="Next fixtures">
              <MatchList matches={upcoming.filter((m) => nextDates.includes(m.date))} seasonLabel={season.label} />
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
