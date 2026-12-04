import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MatchList } from "@/components/match-list";
import { Skeleton } from "@/components/ui";
import { getMatches, getSeason } from "@/lib/data";
import { SeasonHeader } from "../season-header";

export async function generateMetadata({ params }: PageProps<"/seasons/[season]/matches">) {
  return { title: `Results & fixtures ${(await params).season}` };
}

export default function MatchesPage({ params }: PageProps<"/seasons/[season]/matches">) {
  return (
    <Suspense fallback={<Skeleton lines={20} />}>
      {params.then(({ season }) => (
        <MatchesContent label={season} />
      ))}
    </Suspense>
  );
}

async function MatchesContent({ label }: { label: string }) {
  const season = await getSeason(label);
  if (!season) notFound();
  const matches = await getMatches(season);
  const results = matches.filter((m) => m.status === "finished" || m.status === "live");
  const fixtures = matches.filter((m) => m.status !== "finished" && m.status !== "live");
  return (
    <>
      <SeasonHeader season={season} tab="matches" />
      <div className="grid gap-8 lg:grid-cols-2">
        {fixtures.length > 0 && (
          <section>
            <h2 className="mb-3 font-semibold">Fixtures ({fixtures.length})</h2>
            <MatchList matches={fixtures} seasonLabel={season.label} />
          </section>
        )}
        <section className={fixtures.length ? "" : "lg:col-span-2"}>
          <h2 className="mb-3 font-semibold">Results ({results.length})</h2>
          <MatchList matches={[...results].reverse()} seasonLabel={season.label} />
        </section>
      </div>
    </>
  );
}
