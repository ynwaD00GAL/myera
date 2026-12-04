import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageTitle, Skeleton } from "@/components/ui";
import { getSeasons } from "@/lib/data";

export const metadata = { title: "All seasons" };

export default function SeasonsPage() {
  return (
    <>
      <PageTitle sub="Every Premier League season since 1992-93.">All seasons</PageTitle>
      <Suspense fallback={<Skeleton lines={20} />}>
        <SeasonList />
      </Suspense>
    </>
  );
}

async function SeasonList() {
  await connection();
  const seasons = await getSeasons();
  return (
    <>
    <table className="w-full text-sm">
      <thead className="text-xs uppercase text-foreground/50">
        <tr className="border-b border-foreground/10">
          <th className="py-2 text-left font-medium">Season</th>
          <th className="py-2 text-left font-medium">Champions</th>
          <th className="py-2 text-right font-medium">Pts</th>
          <th className="hidden py-2 pl-4 text-left font-medium sm:table-cell">Top scorer</th>
        </tr>
      </thead>
      <tbody>
        {seasons.map((s) => (
          <tr key={s.label} className="border-b border-foreground/5">
            <td className="py-1.5">
              <Link href={`/seasons/${s.label}`} className="font-medium hover:underline">
                {s.label}
              </Link>
            </td>
            <td className="py-1.5">
              {s.champion ? (
                <Link href={`/seasons/${s.label}/${s.champion.slug}`} className="hover:underline">
                  {s.champion.name}
                </Link>
              ) : (
                "–"
              )}
              {s.status === "current" && <span className="ml-1.5 text-xs text-foreground/50">(leaders, in progress)</span>}
            </td>
            <td className="py-1.5 text-right tabular-nums">{s.champion?.points ?? "–"}</td>
            <td className="hidden py-1.5 pl-4 sm:table-cell">
              {s.topScorer ? (
                <>
                  {s.topScorer.name}{" "}
                  <span className="tabular-nums text-foreground/60" title={s.scorersComplete ? undefined : "Goal scorers are incomplete for this season"}>
                    ({s.topScorer.goals}{s.scorersComplete ? "" : "*"})
                  </span>
                </>
              ) : (
                <span className="text-foreground/40">–</span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
    <p className="mt-3 text-xs text-foreground/50">* Goal scorers are incomplete for that season, so the total may be low.</p>
    </>
  );
}

