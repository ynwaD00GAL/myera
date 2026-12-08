import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Note, PageTitle, Skeleton } from "@/components/ui";
import { getClubOptions, getMatchList, getSeasons, type MatchFilters, type MatchList, type MatchListRow, type MatchResult, type MatchSort } from "@/lib/data";
import { formatDate, matchHref } from "@/lib/format";

export const metadata = { title: "Matches" };

const SORTS: Record<MatchSort, string> = { newest: "Newest first", oldest: "Oldest first", goals: "Most goals", margin: "Biggest margin" };
const RESULTS: MatchResult[] = ["win", "draw", "loss", "home", "away"];

type Search = Awaited<PageProps<"/matches">["searchParams"]>;

/** Read and validate the query string; anything malformed is dropped. */
function parse(sp: Search): MatchFilters {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const slug = (k: string) => {
    const v = one(k);
    return v && /^[a-z0-9-]{1,60}$/.test(v) ? v : undefined;
  };
  const season = one("season");
  const result = one("result");
  const sort = one("sort");
  const page = Number(one("page"));
  return {
    season: season && /^\d{4}-\d{2}$/.test(season) ? season : undefined,
    club: slug("club"),
    opponent: slug("opponent"),
    result: result && (RESULTS as string[]).includes(result) ? (result as MatchResult) : undefined,
    sort: sort && sort in SORTS ? (sort as MatchSort) : undefined,
    page: Number.isInteger(page) && page > 1 && page <= 10_000 ? page : undefined,
  };
}

function href(f: MatchFilters): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== "" && !(k === "page" && v === 1)) q.set(k, String(v));
  const s = q.toString();
  return s ? `/matches?${s}` : "/matches";
}

export default function MatchesPage({ searchParams }: PageProps<"/matches">) {
  return (
    <>
      <PageTitle sub="Every Premier League match played since 1992-93. Open a match for its goals, assists, lineups, cards, the table going in and the head-to-head.">Matches</PageTitle>
      <Suspense fallback={<Skeleton lines={20} />}>
        {searchParams.then((sp) => (
          <MatchesContent filters={parse(sp)} />
        ))}
      </Suspense>
    </>
  );
}

async function MatchesContent({ filters }: { filters: MatchFilters }) {
  const [list, seasons, clubs] = await Promise.all([getMatchList(filters), getSeasons(), getClubOptions()]);
  if (!list) notFound();
  return (
    <>
      <FilterForm filters={filters} seasons={seasons.map((s) => s.label)} clubs={clubs} />
      <Summary list={list} />
      {list.rows.length === 0 ? <p className="text-sm text-foreground/60">No matches found.</p> : <Rows rows={list.rows} club={list.club?.slug} />}
      <Pager list={list} filters={filters} />
      <Note>
        Results from openfootball and football-data.org (current season). Scorers from Wikipedia: where a match&apos;s scorers don&apos;t add up to its score they are left out and the match shows how many are unknown. Fixtures still to be played are on each{" "}
        <Link href="/seasons" className="underline">
          season&apos;s
        </Link>{" "}
        results &amp; fixtures page.
      </Note>
    </>
  );
}

const field = "rounded-md border border-foreground/20 bg-background px-2 py-1.5 text-sm text-foreground";

function FilterForm({ filters, seasons, clubs }: { filters: MatchFilters; seasons: string[]; clubs: { slug: string; name: string }[] }) {
  // With a club the result is from its side; without one, home win / draw / away win. (win = home, loss = away without a club.)
  const results: [MatchResult, string][] = filters.club
    ? [
        ["win", "Won"],
        ["draw", "Drawn"],
        ["loss", "Lost"],
      ]
    : [
        ["home", "Home win"],
        ["draw", "Draw"],
        ["away", "Away win"],
      ];
  const selected = filters.result && !results.some(([v]) => v === filters.result) ? ({ win: "home", loss: "away", home: "win", away: "loss", draw: "draw" } as const)[filters.result] : filters.result;
  return (
    <form action="/matches" className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6" aria-label="Filter matches">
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
        Club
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
        Against
        <select name="opponent" defaultValue={filters.opponent ?? ""} className={field}>
          <option value="">Any club</option>
          {clubs.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-foreground/60">
        Result
        <select name="result" defaultValue={selected ?? ""} className={field}>
          <option value="">Any result</option>
          {results.map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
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
      <div className="flex items-end gap-3">
        <button className="rounded-md bg-foreground px-4 py-1.5 text-sm font-semibold text-background">Show</button>
        <Link href="/matches" className="text-sm text-foreground/60 hover:text-foreground hover:underline">
          Clear
        </Link>
      </div>
    </form>
  );
}

const num = (n: number) => n.toLocaleString("en-GB");
const pct = (n: number, of: number) => (of ? `${Math.round((100 * n) / of)}%` : "–");

function Summary({ list }: { list: MatchList }) {
  const s = list.summary;
  if (!s.matches) return null;
  const tiles: { label: string; value: string; sub?: string }[] = s.club
    ? [
        { label: "Matches", value: num(s.matches) },
        { label: `${list.club!.name} won`, value: num(s.club.won), sub: pct(s.club.won, s.matches) },
        { label: "Drawn", value: num(s.club.drawn), sub: pct(s.club.drawn, s.matches) },
        { label: "Lost", value: num(s.club.lost), sub: pct(s.club.lost, s.matches) },
        { label: "Goals for – against", value: `${num(s.club.goalsFor)}–${num(s.club.goalsAgainst)}` },
        { label: "Goals per match", value: (s.goals / s.matches).toFixed(2) },
      ]
    : [
        { label: "Matches", value: num(s.matches) },
        { label: "Home wins", value: num(s.homeWins), sub: pct(s.homeWins, s.matches) },
        { label: "Draws", value: num(s.draws), sub: pct(s.draws, s.matches) },
        { label: "Away wins", value: num(s.awayWins), sub: pct(s.awayWins, s.matches) },
        { label: "Goals per match", value: (s.goals / s.matches).toFixed(2), sub: `${num(s.goals)} goals` },
        { label: "Goalless draws", value: num(s.goalless), sub: pct(s.goalless, s.matches) },
      ];
  return (
    <section className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6" aria-label="Summary">
      {tiles.map((t) => (
        <div key={t.label} className="rounded-lg border border-foreground/10 p-3">
          <div className="truncate text-xs text-foreground/60">{t.label}</div>
          <div className="text-xl font-bold tabular-nums">{t.value}</div>
          {t.sub && <div className="text-xs text-foreground/50 tabular-nums">{t.sub}</div>}
        </div>
      ))}
    </section>
  );
}

function outcome(m: MatchListRow, club: string | undefined) {
  if (!club) return null;
  const [us, them] = m.home.slug === club ? [m.homeScore, m.awayScore] : [m.awayScore, m.homeScore];
  return us > them ? "W" : us < them ? "L" : "D";
}

const OUTCOME_STYLE = { W: "bg-emerald-600 text-white", D: "bg-foreground/30 text-background", L: "bg-red-600 text-white" };

function Rows({ rows, club }: { rows: MatchListRow[]; club?: string }) {
  return (
    <ul className="border-t border-foreground/10">
      {rows.map((m) => {
        const href = matchHref(m.season, m.home.slug, m.away.slug);
        const o = outcome(m, club);
        return (
          <li key={m.id} className="border-b border-foreground/10 py-2">
            <div className="mb-1 flex items-center gap-2 text-xs text-foreground/50">
              <span>{formatDate(m.date)}</span>
              <span>·</span>
              <Link href={`/seasons/${m.season}/matches`} className="hover:underline">
                {m.season}
              </Link>
              {o && <span className={`ml-auto inline-block w-5 rounded text-center font-semibold ${OUTCOME_STYLE[o]}`}>{o}</span>}
            </div>
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm tabular-nums sm:gap-4">
              <Link href={`/seasons/${m.season}/${m.home.slug}`} className={`truncate text-right hover:underline ${m.home.slug === club ? "font-semibold" : ""}`}>
                {m.home.shortName}
              </Link>
              <Link href={href} className="rounded text-center hover:ring-1 hover:ring-foreground/30" aria-label={`${m.home.shortName} ${m.homeScore}–${m.awayScore} ${m.away.shortName}, match details`}>
                <span className={`inline-block min-w-14 rounded px-1.5 py-0.5 font-semibold ${m.status === "live" ? "bg-red-600 text-white" : "bg-foreground/10"}`}>
                  {m.homeScore}–{m.awayScore}
                </span>
                {m.homeHalfTime !== null && m.awayHalfTime !== null && (
                  <span className="block text-[10px] text-foreground/50">
                    HT {m.homeHalfTime}–{m.awayHalfTime}
                  </span>
                )}
              </Link>
              <Link href={`/seasons/${m.season}/${m.away.slug}`} className={`truncate hover:underline ${m.away.slug === club ? "font-semibold" : ""}`}>
                {m.away.shortName}
              </Link>
            </div>
            {(m.scorers.home.length > 0 || m.scorers.away.length > 0) && (
              <Link href={href} className="mt-1 grid grid-cols-[1fr_auto_1fr] gap-2 text-xs text-foreground/60 hover:text-foreground sm:gap-4">
                <span className="text-right">{m.scorers.home.join(", ")}</span>
                <span className="min-w-14" aria-hidden />
                <span>{m.scorers.away.join(", ")}</span>
              </Link>
            )}
            {m.unknownGoals > 0 && <p className="mt-0.5 text-center text-[11px] text-foreground/40">{m.unknownGoals === 1 ? "1 scorer unknown" : `${m.unknownGoals} scorers unknown`}</p>}
          </li>
        );
      })}
    </ul>
  );
}

function Pager({ list, filters }: { list: MatchList; filters: MatchFilters }) {
  const pages = Math.ceil(list.summary.matches / list.pageSize);
  if (pages <= 1) return null;
  const from = (list.page - 1) * list.pageSize + 1;
  const to = Math.min(list.summary.matches, list.page * list.pageSize);
  const link = (page: number, label: string, rel?: string) => (
    <Link href={href({ ...filters, page })} rel={rel} className="rounded-md border border-foreground/20 px-3 py-1 hover:bg-foreground/5">
      {label}
    </Link>
  );
  return (
    <nav className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm" aria-label="Pages">
      <span className="text-foreground/60">
        {num(from)}–{num(to)} of {num(list.summary.matches)} · page {list.page} of {num(pages)}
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
