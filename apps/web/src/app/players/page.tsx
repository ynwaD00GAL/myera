import Link from "next/link";
import { Suspense } from "react";
import { Note, PageTitle, Skeleton } from "@/components/ui";
import { searchPlayers } from "@/lib/data";

export const metadata = { title: "Players" };

export default function PlayersPage({ searchParams }: PageProps<"/players">) {
  return (
    <>
      <PageTitle sub="Everyone with Premier League goals or appearances in MyEra's data.">Players</PageTitle>
      <Suspense fallback={<Skeleton lines={12} />}>
        {searchParams.then((sp) => (
          <Results q={typeof sp.q === "string" ? sp.q.slice(0, 60) : ""} />
        ))}
      </Suspense>
    </>
  );
}

async function Results({ q }: { q: string }) {
  const players = await searchPlayers(q);
  return (
    <>
      <form className="mb-6 flex max-w-md gap-2" action="/players">
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Search by name, e.g. Shearer"
          aria-label="Search players"
          className="flex-1 rounded-md border border-foreground/20 bg-background px-3 py-2"
        />
        <button className="rounded-md bg-foreground px-4 py-2 text-sm font-semibold text-background">Search</button>
      </form>
      <h2 className="mb-2 font-semibold">{q ? `Results for “${q}”` : "Top scorers"}</h2>
      {players.length === 0 ? (
        <p className="text-sm text-foreground/60">No players found.</p>
      ) : (
        <table className="w-full text-sm tabular-nums">
          <thead className="text-xs uppercase text-foreground/50">
            <tr className="border-b border-foreground/10">
              <th className="py-2 text-left font-medium">Player</th>
              <th className="hidden py-2 text-left font-medium sm:table-cell">Clubs</th>
              <th className="hidden py-2 px-1 text-left font-medium md:table-cell">Seasons</th>
              <th className="py-2 px-1 text-right font-medium">Apps</th>
              <th className="py-2 pl-2 text-right font-medium">Goals</th>
            </tr>
          </thead>
          <tbody>
            {players.map((p) => (
              <tr key={p.slug} className="border-b border-foreground/5">
                <td className="py-1.5">
                  <Link href={`/players/${p.slug}`} className="font-medium hover:underline">
                    {p.name}
                  </Link>
                </td>
                <td className="hidden max-w-xs truncate py-1.5 text-foreground/60 sm:table-cell">{p.clubs}</td>
                <td className="hidden py-1.5 px-1 text-foreground/60 md:table-cell">{p.first === p.last ? p.first : `${p.first} – ${p.last}`}</td>
                <td className="py-1.5 px-1 text-right">{p.appearances || "–"}</td>
                <td className="py-1.5 pl-2 text-right font-semibold">{p.goals}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Note>Totals come from MyEra&apos;s data, which is missing some goal scorers and appearances (mostly the 1990s), so some are low.</Note>
    </>
  );
}
