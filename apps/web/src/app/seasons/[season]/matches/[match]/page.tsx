import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Card as Panel, Note, Skeleton } from "@/components/ui";
import { getMatch, lastName, type LineupPlayer, type MatchDetail, type MatchGoal } from "@/lib/data";
import { formatDate, formatKickoff, formatMinute, matchHref, ordinal, parseMatchSlug, signed } from "@/lib/format";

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

      <div className="mb-6 grid gap-6 lg:grid-cols-[3fr_2fr]">
        {played ? <GoalByGoal m={m} /> : <div className="hidden lg:block" />}
        <Context m={m} />
      </div>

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

const GOAL_TYPE = { goal: "Goal", penalty_goal: "Penalty", own_goal: "Own goal" } as const;

/** Every goal in order with the score after it; the score only when every goal is known with its minute. */
function GoalByGoal({ m }: { m: MatchDetail }) {
  if (!m.goals.length) {
    return (
      <Panel title="Goal by goal">
        <p className="text-sm text-foreground/60">{(m.homeScore ?? 0) + (m.awayScore ?? 0) === 0 ? "No goals." : "No scorers recorded for this match."}</p>
      </Panel>
    );
  }
  const complete = m.unknownGoals.home + m.unknownGoals.away === 0 && m.goals.every((g) => g.minute !== null);
  const final = { home: m.homeScore ?? 0, away: m.awayScore ?? 0 };
  let h = 0;
  let a = 0;
  const rows = m.goals.map((g) => {
    if (g.side === "home") h++;
    else a++;
    const [mine, theirs] = g.side === "home" ? [h, a] : [a, h];
    const [finalMine, finalTheirs] = g.side === "home" ? [final.home, final.away] : [final.away, final.home];
    const moment = !complete ? null : finalMine > finalTheirs && mine === finalTheirs + 1 ? "Winner" : mine === theirs ? "Equaliser" : mine === 1 && theirs === 0 ? "Opener" : null;
    return { g, after: `${h}–${a}`, moment };
  });
  return (
    <Panel title="Goal by goal">
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead className="text-xs uppercase text-foreground/50">
            <tr className="border-b border-foreground/10">
              <th className="py-1.5 pr-2 text-right font-medium">Min</th>
              <th className="py-1.5 px-2 text-left font-medium">Scorer</th>
              <th className="py-1.5 px-2 text-left font-medium">Assist</th>
              <th className="py-1.5 px-2 text-left font-medium">Type</th>
              {complete && <th className="py-1.5 pl-2 text-left font-medium">Score</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ g, after, moment }, i) => (
              <tr key={i} className="border-b border-foreground/5 align-top">
                <td className="whitespace-nowrap py-1.5 pr-2 text-right">{formatMinute(g.minute, g.addedTime) || "–"}</td>
                <td className="py-1.5 px-2">
                  {g.player.slug ? (
                    <Link href={`/players/${g.player.slug}`} className="font-medium hover:underline">
                      {g.player.name}
                    </Link>
                  ) : (
                    <span className="font-medium">{g.player.name}</span>
                  )}
                  <span className="block text-xs text-foreground/50">for {(g.side === "home" ? m.home : m.away).shortName}</span>
                </td>
                <td className="py-1.5 px-2">
                  {g.assist ? (
                    <Link href={`/players/${g.assist.slug}`} className="hover:underline">
                      {g.assist.name}
                    </Link>
                  ) : (
                    <span className="text-foreground/30">–</span>
                  )}
                </td>
                <td className="whitespace-nowrap py-1.5 px-2 text-xs text-foreground/70">{GOAL_TYPE[g.type]}</td>
                {complete && (
                  <td className="whitespace-nowrap py-1.5 pl-2">
                    {after}
                    {moment && <span className={`ml-2 rounded px-1.5 py-0.5 text-xs ${moment === "Winner" ? "bg-emerald-600/15 text-emerald-700 dark:text-emerald-300" : "bg-foreground/10 text-foreground/70"}`}>{moment}</span>}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {m.unknownGoals.home + m.unknownGoals.away > 0 && (
        <Note>
          {m.unknownGoals.home + m.unknownGoals.away === 1 ? "One goal has" : `${m.unknownGoals.home + m.unknownGoals.away} goals have`} no known scorer, so the running score isn&apos;t shown.
        </Note>
      )}
      {m.unknownGoals.home + m.unknownGoals.away === 0 && !complete && <Note>Some goals have no minute, so the running score isn&apos;t shown.</Note>}
    </Panel>
  );
}

/** Before kick-off: league positions, the reverse fixture and cards. */
function Context({ m }: { m: MatchDetail }) {
  const reverse = m.meetings.find((x) => x.label === m.season.label);
  const s = m.standingsBefore;
  const line = (club: MatchDetail["home"], st: NonNullable<MatchDetail["standingsBefore"]>["home"]) => (
    <tr className="border-b border-foreground/5">
      <td className="py-1.5 pr-2 font-semibold">{ordinal(st.position)}</td>
      <td className="py-1.5 px-2">{club.shortName}</td>
      <td className="py-1.5 px-2 text-right text-foreground/60">{st.played}</td>
      <td className="hidden py-1.5 px-2 text-right text-foreground/60 sm:table-cell">
        {st.won}-{st.drawn}-{st.lost}
      </td>
      <td className="py-1.5 px-2 text-right text-foreground/60">{signed(st.goalDifference)}</td>
      <td className="py-1.5 pl-2 text-right font-semibold">{st.points}</td>
    </tr>
  );
  return (
    <Panel title="Before kick-off">
      {s ? (
        <table className="mb-2 w-full text-sm tabular-nums">
          <thead className="text-xs uppercase text-foreground/50">
            <tr className="border-b border-foreground/10">
              <th className="py-1.5 pr-2 text-left font-medium">Pos</th>
              <th className="py-1.5 px-2 text-left font-medium">Club</th>
              <th className="py-1.5 px-2 text-right font-medium">P</th>
              <th className="hidden py-1.5 px-2 text-right font-medium sm:table-cell">W-D-L</th>
              <th className="py-1.5 px-2 text-right font-medium">GD</th>
              <th className="py-1.5 pl-2 text-right font-medium">Pts</th>
            </tr>
          </thead>
          <tbody>
            {line(m.home, s.home)}
            {line(m.away, s.away)}
          </tbody>
        </table>
      ) : (
        <p className="mb-2 text-sm text-foreground/60">Opening day of the season: no table yet.</p>
      )}
      {s && <p className="mb-4 text-xs text-foreground/50">League table before this match day, from results only ({s.clubs} clubs; points deductions not applied).</p>}

      {reverse && (
        <p className="mb-2 text-sm">
          <span className="text-foreground/60">{new Date(`${reverse.date}T12:00:00Z`) < new Date(`${m.date}T12:00:00Z`) ? "Earlier this season: " : "Later this season: "}</span>
          <Link href={matchHref(reverse.label, reverse.home.slug, reverse.away.slug)} className="tabular-nums hover:underline">
            {reverse.home.shortName} {reverse.homeScore}–{reverse.awayScore} {reverse.away.shortName}
          </Link>{" "}
          <span className="text-xs text-foreground/50">({formatDate(reverse.date)})</span>
        </p>
      )}
      {m.cards && (
        <p className="text-sm">
          <span className="text-foreground/60">Cards: </span>
          {m.home.shortName} <CardCount {...m.cards.home} />
          <span className="text-foreground/40"> · </span>
          {m.away.shortName} <CardCount {...m.cards.away} />
        </p>
      )}
    </Panel>
  );
}

function CardCount({ yellow, red }: { yellow: number; red: number }) {
  return (
    <span className="inline-flex items-center gap-1 tabular-nums" aria-label={`${yellow} yellow, ${red} red`}>
      <span aria-hidden className="inline-block h-3 w-2 rounded-[2px] bg-yellow-400" />
      {yellow}
      <span aria-hidden className="ml-1 inline-block h-3 w-2 rounded-[2px] bg-red-600" />
      {red}
    </span>
  );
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
