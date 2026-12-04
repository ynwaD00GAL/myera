import Link from "next/link";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { LeagueTable } from "@/components/league-table";
import { MatchList } from "@/components/match-list";
import { Card, MoreLink, PageTitle, Skeleton } from "@/components/ui";
import { getClubOptions, getCurrentSeason, getMatches, getTable, relegationPlaces } from "@/lib/data";
import { ERA_COOKIE, parseEraCookie } from "@/lib/era-cookie";

export default function Home() {
  return (
    <Suspense fallback={<Skeleton lines={12} />}>
      <CurrentSeason />
    </Suspense>
  );
}

async function CurrentSeason() {
  // Reading the cookie makes this render per request (never at build time, when there's no database).
  const era = parseEraCookie((await cookies()).get(ERA_COOKIE)?.value);
  const season = await getCurrentSeason();
  if (!season) return <PageTitle sub="The worker hasn't loaded any seasons yet.">MyEra</PageTitle>;

  const [table, matches, clubs] = await Promise.all([getTable(season), getMatches(season), getClubOptions()]);
  const eraClub = era ? clubs.find((c) => c.slug === era.club) : undefined;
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
      <div className="mb-6 rounded-lg border border-foreground/10 bg-foreground/[0.03] p-4 text-sm">
        {era && eraClub ? (
          <Link href={`/era/${era.club}/${era.from}`} className="font-semibold hover:underline">
            Your era: {eraClub.name} since {era.from} →
          </Link>
        ) : (
          <>
            <Link href="/era" className="font-semibold hover:underline">
              Set up your era →
            </Link>{" "}
            <span className="text-foreground/60">Pick your club and the season you started watching.</span>
          </>
        )}
      </div>
      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <Card title="Table" action={<MoreLink href={`/seasons/${season.label}`}>Full table</MoreLink>}>
          <LeagueTable rows={table} seasonLabel={season.label} relegated={relegationPlaces(season.startYear)} finished={false} highlight={era?.club} />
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
