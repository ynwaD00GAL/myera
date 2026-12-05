import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Card as Panel, Note, Skeleton } from "@/components/ui";
import { getMatch, type LineupPlayer, type MatchDetail, type MatchGoal } from "@/lib/data";
import { formatDate, formatKickoff, formatMinute, matchHref, parseMatchSlug } from "@/lib/format";

type Props = PageProps<"/seasons/[season]/matches/[match]">;

async function load(params: Props["params"]) {
  const { season, match } = await params;
  const slugs = parseMatchSlug(match);
  return slugs ? getMatch(season, slugs.home, slugs.away) : null;
}

export async function generateMetadata({ params }: Props) {
  const m = await load(params);
  if (!m) return { title: "Match" };
  const score = m.homeScore !== null && m.awayScore !== null ? ` ${m.homeScore}–${m.awayScore} ` : " v ";
  return { title: `${m.home.shortName}${score}${m.away.shortName} · ${m.season.label}` };
}

export default function MatchPage({ params }: Props) {
  return (
    <Suspense fallback={<Skeleton lines={16} />}>
      {load(params).then((m) => {
        if (!m) notFound();
        return <MatchContent m={m} />;
      })}
    </Suspense>
  );
}

function MatchContent({ m }: { m: MatchDetail }) {
  const played = m.status === "finished" || m.status === "live";
  const facts = [m.venue, m.referee && `Referee: ${m.referee}`, m.attendance && `Attendance: ${m.attendance.toLocaleString("en-GB")}`].filter(Boolean);
  return (
    <>
      <p className="mb-4 text-sm text-foreground/60">
        <Link href={`/seasons/${m.season.label}/matches`} className="hover:underline">
          {m.season.label} results
        </Link>
        {" · "}
        {formatDate(m.date)}
        {m.matchday ? ` · Matchday ${m.matchday}` : ""}
      </p>

      <section className="mb-6 rounded-lg border border-foreground/10 p-4 sm:p-6" aria-label="Score">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-6">
          <Link href={`/seasons/${m.season.label}/${m.home.slug}`} className="text-right text-lg font-bold hover:underline sm:text-2xl">
            {m.home.name}
          </Link>
          <div className="text-center">
            {played ? (
              <span className={`inline-block rounded-md px-3 py-1 text-2xl font-bold tabular-nums sm:text-4xl ${m.status === "live" ? "bg-red-600 text-white" : "bg-foreground/10"}`}>
                {m.homeScore}–{m.awayScore}
              </span>
            ) : (
              <span className="text-lg text-foreground/60">{m.status === "scheduled" ? (m.kickoffAt ? formatKickoff(m.kickoffAt) : "TBC") : m.status}</span>
            )}
            {m.status === "live" && <div className="mt-1 text-xs font-semibold text-red-600">Live</div>}
            {m.homeHalfTime !== null && m.awayHalfTime !== null && (
              <div className="mt-1 text-xs text-foreground/60 tabular-nums">
                Half-time {m.homeHalfTime}–{m.awayHalfTime}
              </div>
            )}
          </div>
          <Link href={`/seasons/${m.season.label}/${m.away.slug}`} className="text-lg font-bold hover:underline sm:text-2xl">
            {m.away.name}
          </Link>
        </div>

        {played && (m.goals.length > 0 || m.unknownGoals.home + m.unknownGoals.away > 0) && (
          <div className="mt-4 grid grid-cols-[1fr_auto_1fr] gap-3 text-sm sm:gap-6">
            <GoalList goals={m.goals.filter((g) => g.side === "home")} unknown={m.unknownGoals.home} align="right" />
            <span className="w-16 sm:w-24" aria-hidden />
            <GoalList goals={m.goals.filter((g) => g.side === "away")} unknown={m.unknownGoals.away} align="left" />
          </div>
        )}
        {facts.length > 0 && <p className="mt-4 text-center text-xs text-foreground/50">{facts.join(" · ")}</p>}
      </section>

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        {m.lineups ? (
          <Panel title="Lineups">
            <div className="grid gap-6 sm:grid-cols-2">
              <Lineup title={m.home.shortName} players={m.lineups.home} goals={m.goals} side="home" />
              <Lineup title={m.away.shortName} players={m.lineups.away} goals={m.goals} side="away" />
            </div>
            <Note>Minutes count stoppage time as the 90th minute. Lineups from ESPN (2001-02 on).</Note>
          </Panel>
        ) : (
          played && (
            <Panel title="Lineups">
              <p className="text-sm text-foreground/60">{m.season.startYear < 2001 ? "No lineups before 2001-02." : "No lineup for this match yet."}</p>
            </Panel>
          )
        )}
        <Meetings m={m} />
      </div>
    </>
  );
}

/** "Kevin De Bruyne" → "De Bruyne"; single names stay whole. */
function lastName(name: string) {
  const parts = name.split(" ");
  if (parts.length < 2) return name;
  const particles = new Set(["de", "da", "van", "von", "der", "di", "le", "la", "dos", "del"]);
  let i = parts.length - 1;
  while (i > 1 && particles.has(parts[i - 1]!.toLowerCase())) i--;
  return parts.slice(i).join(" ");
}

function goalLabel(g: MatchGoal) {
  return `${formatMinute(g.minute, g.addedTime)}${g.type === "penalty_goal" ? " pen" : g.type === "own_goal" ? " og" : ""}`.trim();
}

function GoalList({ goals, unknown, align }: { goals: MatchGoal[]; unknown: number; align: "left" | "right" }) {
  // One line per scorer: "Gerrard 23' (Alonso), 67' pen".
  const byScorer = new Map<string, { g: MatchGoal; goals: MatchGoal[] }>();
  for (const g of goals) {
    const key = `${g.player.slug ?? g.player.name}-${g.type === "own_goal"}`;
    const e = byScorer.get(key) ?? { g, goals: [] };
    e.goals.push(g);
    byScorer.set(key, e);
  }
  return (
    <ul className={`space-y-0.5 ${align === "right" ? "text-right" : ""}`}>
      {[...byScorer.entries()].map(([key, { g, goals: mine }]) => (
        <li key={key}>
          {g.player.slug ? (
            <Link href={`/players/${g.player.slug}`} className="hover:underline">
              {g.player.name}
            </Link>
          ) : (
            g.player.name
          )}{" "}
          <span className="text-foreground/60 tabular-nums">
            {mine.map((x, i) => (
              <span key={i}>
                {i > 0 && ", "}
                {goalLabel(x)}
                {x.assist && (
                  <span className="text-xs">
                    {" "}
                    (
                    <Link href={`/players/${x.assist.slug}`} className="hover:underline" title={`Assist: ${x.assist.name}`}>
                      {lastName(x.assist.name)}
                    </Link>
                    )
                  </span>
                )}
              </span>
            ))}
          </span>
        </li>
      ))}
      {unknown > 0 && <li className="text-foreground/50">{unknown === 1 ? "1 goal, scorer unknown" : `${unknown} goals, scorers unknown`}</li>}
    </ul>
  );
}

function Lineup({ title, players, goals, side }: { title: string; players: LineupPlayer[]; goals: MatchGoal[]; side: "home" | "away" }) {
  const scored = new Map<string, number>();
  for (const g of goals) if (g.side === side && g.type !== "own_goal" && g.player.slug) scored.set(g.player.slug, (scored.get(g.player.slug) ?? 0) + 1);
  const starters = players.filter((p) => p.started);
  const subs = players.filter((p) => !p.started);
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      <PlayerRows players={starters} scored={scored} />
      {subs.length > 0 && (
        <>
          <h4 className="mt-3 mb-1 text-xs font-medium uppercase tracking-wide text-foreground/50">Substitutes used</h4>
          <PlayerRows players={subs} scored={scored} />
        </>
      )}
    </div>
  );
}

function PlayerRows({ players, scored }: { players: LineupPlayer[]; scored: Map<string, number> }) {
  return (
    <ul className="text-sm tabular-nums">
      {players.map((p) => {
        const goals = scored.get(p.slug) ?? 0;
        return (
          <li key={p.slug} className="flex items-baseline gap-2 border-b border-foreground/5 py-1">
            <span className="w-6 text-right text-xs text-foreground/50">{p.shirtNumber ?? ""}</span>
            <span className="min-w-0 flex-1 truncate">
              <Link href={`/players/${p.slug}`} className="hover:underline">
                {p.name}
              </Link>
              {goals > 0 && (
                <span className="ml-1.5 text-xs font-semibold" title={goals === 1 ? "1 goal" : `${goals} goals`}>
                  {goals === 1 ? "⚽" : `⚽×${goals}`}
                </span>
              )}
              {(p.assists ?? 0) > 0 && (
                <span className="ml-1.5 rounded bg-foreground/10 px-1 text-[10px] font-semibold" title={p.assists === 1 ? "1 assist" : `${p.assists} assists`}>
                  A{p.assists! > 1 ? `×${p.assists}` : ""}
                </span>
              )}
              {p.cards.map((c, i) => (
                <Card key={i} type={c.type} minute={formatMinute(c.minute, c.addedTime)} />
              ))}
            </span>
            {p.subOn !== null && (
              <span className="text-xs text-green-700 dark:text-green-400" title={`Came on ${formatMinute(p.subOn)}`}>
                ▲ {formatMinute(p.subOn)}
              </span>
            )}
            {p.subOff !== null && (
              <span className="text-xs text-red-700 dark:text-red-400" title={`Substituted ${formatMinute(p.subOff)}`}>
                ▼ {formatMinute(p.subOff)}
              </span>
            )}
            <span className="w-12 text-right text-xs text-foreground/50" title="Minutes played">
              {p.minutes !== null ? `${p.minutes} min` : ""}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Meetings({ m }: { m: MatchDetail }) {
  if (!m.meetings.length) {
    return (
      <Panel title="Other Premier League meetings">
        <p className="text-sm text-foreground/60">This is the only Premier League meeting.</p>
      </Panel>
    );
  }
  // Record from the home side's point of view, over all other meetings.
  let w = 0;
  let d = 0;
  let l = 0;
  for (const x of m.meetings) {
    const [us, them] = x.home.slug === m.home.slug ? [x.homeScore, x.awayScore] : [x.awayScore, x.homeScore];
    if (us > them) w++;
    else if (us < them) l++;
    else d++;
  }
  return (
    <Panel title="Other Premier League meetings">
      <p className="mb-3 text-sm tabular-nums">
        <span className="font-semibold">{m.home.shortName}</span> {w} won · {d} drawn · {l} lost
      </p>
      <ul className="text-sm tabular-nums">
        {m.meetings.slice(0, 12).map((x) => (
          <li key={`${x.label}-${x.home.slug}`} className="border-b border-foreground/5">
            <Link href={matchHref(x.label, x.home.slug, x.away.slug)} className="grid grid-cols-[4.5rem_1fr_auto_1fr] items-baseline gap-2 py-1.5 hover:bg-foreground/5">
              <span className="text-xs text-foreground/50">{x.label}</span>
              <span className="truncate text-right">{x.home.shortName}</span>
              <span className="rounded bg-foreground/10 px-1.5 text-center font-semibold">
                {x.homeScore}–{x.awayScore}
              </span>
              <span className="truncate">{x.away.shortName}</span>
            </Link>
          </li>
        ))}
      </ul>
      {m.meetings.length > 12 && <Note>And {m.meetings.length - 12} earlier meetings.</Note>}
    </Panel>
  );
}

const CARD_LABEL = { yellow_card: "Booked", second_yellow: "Sent off (second yellow)", red_card: "Sent off" } as const;

/** A booking: yellow block, red block, or yellow+red for a second yellow. */
function Card({ type, minute }: { type: keyof typeof CARD_LABEL; minute: string }) {
  const label = `${CARD_LABEL[type]}${minute ? ` ${minute}` : ""}`;
  return (
    <span className="ml-1.5 inline-flex items-center gap-0.5 align-baseline text-[10px] text-foreground/60" title={label}>
      {type !== "red_card" && <span aria-hidden className="inline-block h-3 w-2 rounded-[2px] bg-yellow-400" />}
      {type !== "yellow_card" && <span aria-hidden className="inline-block h-3 w-2 rounded-[2px] bg-red-600" />}
      <span className="sr-only">{label}</span>
      <span aria-hidden>{minute}</span>
    </span>
  );
}
