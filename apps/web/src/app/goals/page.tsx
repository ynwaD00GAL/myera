import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Note, PageTitle, Skeleton } from "@/components/ui";
import { getClubOptions, getGoals, getSeasons, type GoalFilters, type GoalList, type GoalRow, type GoalSort, type GoalType } from "@/lib/data";
import { formatDate, formatMinute, matchHref } from "@/lib/format";

export const metadata = { title: "Goals" };

const TYPES: Record<GoalType, string> = { goal: "Goal", penalty_goal: "Penalty", own_goal: "Own goal" };
const SORTS: Record<GoalSort, string> = { newest: "Newest first", oldest: "Oldest first", latest: "Latest in the match" };
const PERIODS = ["1–15", "16–30", "31–45+", "46–60", "61–75", "76–90+"];

type Search = Awaited<PageProps<"/goals">["searchParams"]>;

/** Read and validate the query string; anything malformed is dropped. */
function parse(sp: Search): GoalFilters {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const slug = (k: string) => {
    const v = one(k);
    return v && /^[a-z0-9-]{1,60}$/.test(v) ? v : undefined;
  };
  const season = one("season");
  const type = one("type");
  const sort = one("sort");
  const page = Number(one("page"));
  return {
    season: season && /^\d{4}-\d{2}$/.test(season) ? season : undefined,
    club: slug("club"),
    against: slug("against"),
    type: type && type in TYPES ? (type as GoalType) : undefined,
    scorer: one("scorer")?.trim().slice(0, 60) || undefined,
    sort: sort && sort in SORTS ? (sort as GoalSort) : undefined,
    page: Number.isInteger(page) && page > 1 && page <= 10_000 ? page : undefined,
  };
}

/** /goals?season=…&page=… with empty values left out. */
function href(f: GoalFilters): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== "" && !(k === "page" && v === 1)) q.set(k, String(v));
  const s = q.toString();
  return s ? `/goals?${s}` : "/goals";
}

export default function GoalsPage({ searchParams }: PageProps<"/goals">) {
  return (
    <>
      <PageTitle sub="Every Premier League goal with a known scorer: when it was scored, who scored it, who assisted it and what it did to the score.">Goals</PageTitle>
      <Suspense fallback={<Skeleton lines={20} />}>
        {searchParams.then((sp) => (
          <GoalsContent filters={parse(sp)} />
        ))}
      </Suspense>
    </>
  );
}

async function GoalsContent({ filters }: { filters: GoalFilters }) {
  const [list, seasons, clubs] = await Promise.all([getGoals(filters), getSeasons(), getClubOptions()]);
  if (!list) notFound();
  return (
    <>
      <FilterForm filters={filters} seasons={seasons.map((s) => s.label)} clubs={clubs} />
      <Summary list={list} filters={filters} />
      {list.rows.length === 0 ? <p className="text-sm text-foreground/60">No goals match these filters.</p> : <GoalTable rows={list.rows} />}
      <Pager list={list} filters={filters} />
      <Note>
        Goals come from Wikipedia&apos;s club-season articles; a match&apos;s scorers are kept only when they add up to its score, so some goals (mostly in the 1990s) have no scorer and aren&apos;t listed. Minutes are complete from 2009-10.
        Assists come from ESPN: every goal from 2012-13, some from 2002-03 to 2011-12, none before. The score after each goal, and whether it was the winner or an equaliser, is shown only when every goal of the match is known with its minute.
      </Note>
    </>
  );
}

const field = "rounded-md border border-foreground/20 bg-background px-2 py-1.5 text-sm text-foreground";

function FilterForm({ filters, seasons, clubs }: { filters: GoalFilters; seasons: string[]; clubs: { slug: string; name: string }[] }) {
  return (
    <form action="/goals" className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label="Filter goals">
      <label className="flex flex-col gap-1 text-xs text-foreground/60">
        Season
        <select name="season" defaultValue={filters.season ?? ""} className={field}>
          <option value="">All seasons</option>
          {seasons.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-foreground/60">
        Scored for
        <select name="club" defaultValue={filters.club ?? ""} className={field}>
          <option value="">Any club</option>
          {clubs.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-foreground/60">
        Scored against
        <select name="against" defaultValue={filters.against ?? ""} className={field}>
          <option value="">Any club</option>
          {clubs.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-foreground/60">
        Type
        <select name="type" defaultValue={filters.type ?? ""} className={field}>
          <option value="">All goals</option>
          <option value="goal">Goals (not penalties or own goals)</option>
          <option value="penalty_goal">Penalties</option>
          <option value="own_goal">Own goals</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-foreground/60">
        Scorer
        <input type="search" name="scorer" defaultValue={filters.scorer ?? ""} placeholder="e.g. Shearer" className={field} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-foreground/60">
        Order
        <select name="sort" defaultValue={filters.sort ?? "newest"} className={field}>
          {Object.entries(SORTS).map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div className="col-span-2 flex items-end gap-3 sm:col-span-1 lg:col-span-2">
        <button className="rounded-md bg-foreground px-4 py-1.5 text-sm font-semibold text-background">Show goals</button>
        <Link href="/goals" className="text-sm text-foreground/60 hover:text-foreground hover:underline">
          Clear
        </Link>
      </div>
    </form>
  );
}

const pct = (n: number, of: number) => (of ? `${Math.round((100 * n) / of)}%` : "–");
const num = (n: number) => n.toLocaleString("en-GB");

function Summary({ list, filters }: { list: GoalList; filters: GoalFilters }) {
  const s = list.summary;
  if (s.goals === 0) return null;
  const max = Math.max(...s.byPeriod, 1);
  const tiles = [
    { label: "Goals listed", value: num(s.goals) },
    { label: "Penalties", value: num(s.penalties), sub: pct(s.penalties, s.goals) },
    { label: "Own goals", value: num(s.ownGoals), sub: pct(s.ownGoals, s.goals) },
    { label: "With an assist", value: num(s.withAssist), sub: pct(s.withAssist, s.goals) },
  ];
  return (
    <section className="mb-6 grid gap-4 lg:grid-cols-2" aria-label="Summary">
      <div className="grid grid-cols-2 content-start gap-3">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-lg border border-foreground/10 p-3">
            <div className="text-xs text-foreground/60">{t.label}</div>
            <div className="text-xl font-bold tabular-nums">
              {t.value}
              {t.sub && <span className="ml-1.5 text-sm font-normal text-foreground/50">{t.sub}</span>}
            </div>
          </div>
        ))}
        {s.scored !== null && s.scored > s.goals && (
          <p className="col-span-2 text-xs text-foreground/50">
            {num(s.scored - s.goals)} of the {num(s.scored)} goals {filters.club || filters.against ? "these filters cover" : "scored"} ({pct(s.scored - s.goals, s.scored)}) have no known scorer.
          </p>
        )}
      </div>
      {s.withMinute > 0 && (
        <div className="rounded-lg border border-foreground/10 p-3">
          <div className="mb-2 text-xs text-foreground/60">
            When they were scored (minute){s.withMinute < s.goals ? ` · the ${num(s.withMinute)} goals with a minute` : ""}
          </div>
          <ul className="space-y-1.5">
            {s.byPeriod.map((n, i) => (
              <li key={PERIODS[i]} className="grid grid-cols-[3.5rem_1fr_5rem] items-center gap-2 text-xs tabular-nums">
                <span className="text-foreground/60">{PERIODS[i]}</span>
                <span className="h-3 rounded-sm bg-foreground/5">
                  <span className="block h-3 rounded-sm bg-foreground/60" style={{ width: `${(100 * n) / max}%` }} />
                </span>
                <span className="text-right">
                  {num(n)} <span className="text-foreground/50">{pct(n, s.withMinute)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

const TYPE_BADGE: Record<GoalType, string> = {
  goal: "text-foreground/70",
  penalty_goal: "bg-sky-600/15 text-sky-700 dark:text-sky-300",
  own_goal: "bg-amber-600/15 text-amber-700 dark:text-amber-300",
};

function PlayerLink({ p, className = "" }: { p: { slug: string | null; name: string }; className?: string }) {
  return p.slug ? (
    <Link href={`/players/${p.slug}`} className={`hover:underline ${className}`}>
      {p.name}
    </Link>
  ) : (
    <span className={className}>{p.name}</span>
  );
}

function GoalTable({ rows }: { rows: GoalRow[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm tabular-nums">
        <thead className="text-xs uppercase text-foreground/50">
          <tr className="border-b border-foreground/10">
            <th className="hidden py-2 pr-2 text-left font-medium sm:table-cell">Date</th>
            <th className="py-2 pr-2 text-left font-medium sm:px-2">Match</th>
            <th className="py-2 px-2 text-right font-medium">Min</th>
            <th className="py-2 px-2 text-left font-medium">Scorer</th>
            <th className="hidden py-2 px-2 text-left font-medium md:table-cell">Assist</th>
            <th className="py-2 px-2 text-left font-medium">Type</th>
            <th className="hidden py-2 pl-2 text-left font-medium sm:table-cell">Score after</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((g) => (
            <tr key={g.id} className="border-b border-foreground/5 align-top">
              <td className="hidden whitespace-nowrap py-1.5 pr-2 text-foreground/60 sm:table-cell">
                <span className="hidden lg:inline">{formatDate(g.date)}</span>
                <span className="lg:hidden">{g.date}</span>
              </td>
              <td className="py-1.5 pr-2 sm:px-2 sm:whitespace-nowrap">
                <Link href={matchHref(g.season, g.home.slug, g.away.slug)} className="hover:underline">
                  <span className={g.side === "home" ? "font-semibold" : ""}>{g.home.shortName}</span> {g.homeScore}–{g.awayScore}{" "}
                  <span className={g.side === "away" ? "font-semibold" : ""}>{g.away.shortName}</span>
                </Link>
                <span className="block text-xs text-foreground/50 sm:hidden">{formatDate(g.date)}</span>
              </td>
              <td className="whitespace-nowrap py-1.5 px-2 text-right">{formatMinute(g.minute, g.addedTime) || "–"}</td>
              <td className="py-1.5 px-2">
                <PlayerLink p={g.scorer} className="font-medium" />
                <span className="block text-xs text-foreground/50">
                  for {(g.side === "home" ? g.home : g.away).shortName}
                  {g.assist && (
                    <span className="md:hidden">
                      {" · assist "}
                      <PlayerLink p={g.assist} />
                    </span>
                  )}
                </span>
              </td>
              <td className="hidden py-1.5 px-2 md:table-cell">{g.assist ? <PlayerLink p={g.assist} /> : <span className="text-foreground/30">–</span>}</td>
              <td className="whitespace-nowrap py-1.5 px-2">
                <span className={`rounded px-1.5 py-0.5 text-xs ${TYPE_BADGE[g.type]}`}>{TYPES[g.type]}</span>
              </td>
              <td className="hidden whitespace-nowrap py-1.5 pl-2 sm:table-cell">
                {g.scoreAfter ? (
                  <>
                    {g.scoreAfter.home}–{g.scoreAfter.away}
                    {g.moment && (
                      <span className={`ml-2 rounded px-1.5 py-0.5 text-xs ${g.moment === "winner" ? "bg-emerald-600/15 text-emerald-700 dark:text-emerald-300" : "bg-foreground/10 text-foreground/70"}`}>
                        {g.moment === "winner" ? "Winner" : "Equaliser"}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-foreground/30">–</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Pager({ list, filters }: { list: GoalList; filters: GoalFilters }) {
  const pages = Math.ceil(list.total / list.pageSize);
  if (pages <= 1) return null;
  const from = (list.page - 1) * list.pageSize + 1;
  const to = Math.min(list.total, list.page * list.pageSize);
  const link = (page: number, label: string, rel?: string) => (
    <Link href={href({ ...filters, page })} rel={rel} className="rounded-md border border-foreground/20 px-3 py-1 hover:bg-foreground/5">
      {label}
    </Link>
  );
  return (
    <nav className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm" aria-label="Pages">
      <span className="text-foreground/60">
        {num(from)}–{num(to)} of {num(list.total)} · page {list.page} of {num(pages)}
      </span>
      <span className="flex gap-2">
        {list.page > 1 && link(1, "« First")}
        {list.page > 1 && link(list.page - 1, "‹ Previous", "prev")}
        {list.page < pages && link(list.page + 1, "Next ›", "next")}
        {list.page < pages && link(pages, "Last »")}
      </span>
    </nav>
  );
}
