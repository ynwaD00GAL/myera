import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";
import {
  matchEvents,
  matches,
  players,
  playerSourceIds,
  seasonCoverage,
  seasons,
  teams,
  teamSeasons,
  type Db,
} from "@myera/db";
import {
  findTeam,
  isWikiApiOk,
  parseClubSeasonArticle,
  parseWikiQuery,
  seasonArticleTitles,
  SourceClient,
  WIKI_MIN_INTERVAL_MS,
  wikiContentUrl,
  wikiResolveUrl,
  type WikiGoal,
  type WikiMatch,
} from "@myera/sources";
import type { RunContext } from "../run.ts";
import { currentSeasonStartYear, FIRST_PL_SEASON } from "../seasons.ts";
import { rebuildPlayerSeasonGoals } from "./rebuild-stats.ts";

export interface ScorerOptions {
  from?: number;
  to?: number;
  /** Redo seasons that already have scorers. */
  force?: boolean;
  dryRun?: boolean;
}

export type DbMatch = { id: number; home: number; away: number; date: string; hs: number; as: number };
type Side = "home" | "away";
/** A scorer list offered for one side of one match, and where it came from. */
export type Candidate = { goals: WikiGoal[]; fromOwnArticle: boolean };

const DAY = 86_400_000;
const dayDiff = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY;

/** Fetch the club-season articles for one season: one request for all clubs, plus one for fallbacks. */
export async function fetchSeasonArticles(client: SourceClient, clubs: { slug: string }[], startYear: number, maxAgeMs = Number.POSITIVE_INFINITY) {
  const articles = new Map<string, string>(); // slug -> wikitext
  const requestKeys: string[] = [];
  let pending = clubs.map((c) => ({ slug: c.slug, titles: seasonArticleTitles(c.slug, startYear) }));
  for (let attempt = 0; pending.length && attempt < 3; attempt++) {
    const ask = pending.filter((p) => p.titles[attempt]).map((p) => ({ slug: p.slug, title: p.titles[attempt]! }));
    if (!ask.length) break;
    const content = new Map<string, string>();
    const finalTitle = new Map<string, string>();
    let rvcontinue: string | undefined;
    do {
      const url = wikiContentUrl(ask.map((a) => a.title), rvcontinue);
      requestKeys.push(url);
      const res = await client.get(url, { accept: isWikiApiOk, maxAgeMs });
      const q = parseWikiQuery(res.body, ask.map((a) => a.title));
      for (const [k, v] of q.content) content.set(k, v);
      for (const [k, v] of q.finalTitle) finalTitle.set(k, v);
      rvcontinue = q.rvcontinue;
    } while (rvcontinue);
    for (const a of ask) {
      const wt = content.get(finalTitle.get(a.title) ?? a.title);
      if (wt) articles.set(a.slug, wt);
    }
    pending = pending.filter((p) => !articles.has(p.slug));
  }
  return { articles, missing: pending.map((p) => p.slug), requestKeys };
}

/** Tie a parsed match to the stored league match, or null when it isn't one (cups, friendlies, mismatches). */
export function linkToLeagueMatch(m: WikiMatch, clubId: number, oppId: number, dbMatches: DbMatch[]): { match: DbMatch; clubIsHome: boolean } | null {
  const pair = dbMatches.filter((d) => (d.home === clubId && d.away === oppId) || (d.home === oppId && d.away === clubId));
  let pick: DbMatch | undefined;
  if (m.date) {
    pick = pair.filter((d) => dayDiff(d.date, m.date!) <= 3).sort((a, b) => dayDiff(a.date, m.date!) - dayDiff(b.date, m.date!))[0];
  } else if (m.clubIsHome !== null) {
    pick = pair.find((d) => (d.home === clubId) === m.clubIsHome);
  }
  if (!pick) return null;
  const clubIsHome = pick.home === clubId;
  if (m.clubIsHome !== null && m.clubIsHome !== clubIsHome) return null;
  const [a, b] = m.score;
  const homeAway = a === pick.hs && b === pick.as;
  const clubFirst = clubIsHome ? homeAway : a === pick.as && b === pick.hs;
  const ok = m.scoreOrder === "home-away" ? homeAway : homeAway || clubFirst;
  return ok ? { match: pick, clubIsHome } : null;
}

/** Best exact scorer list for a side: count must equal goals; prefer minutes, then the club's own article. */
export function chooseSide(cands: Candidate[], goals: number): WikiGoal[] | null {
  if (goals === 0) return [];
  const exact = cands.filter((c) => c.goals.length === goals);
  if (!exact.length) return null;
  const score = (c: Candidate) => (c.goals.every((g) => g.minute !== null) ? 2 : 0) + (c.fromOwnArticle ? 1 : 0);
  return exact.sort((x, y) => score(y) - score(x))[0]!.goals;
}

function slugify(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Map Wikipedia link targets to player ids, creating players as needed. Unseen targets are resolved through redirects (50 per request). */
export async function resolvePlayers(db: Db, client: SourceClient, targets: Set<string>, dryRun: boolean): Promise<Map<string, number>> {
  const known = new Map(
    (await db.select({ id: playerSourceIds.externalId, playerId: playerSourceIds.playerId }).from(playerSourceIds).where(eq(playerSourceIds.source, "wikipedia"))).map(
      (r) => [r.id, r.playerId],
    ),
  );
  const unseen = [...targets].filter((t) => !known.has(t)).sort();
  if (dryRun || !unseen.length) return known;

  // raw target -> canonical title
  const canonical = new Map<string, string>();
  for (let i = 0; i < unseen.length; i += 50) {
    const batch = unseen.slice(i, i + 50);
    const res = await client.get(wikiResolveUrl(batch), { accept: isWikiApiOk });
    const q = parseWikiQuery(res.body, batch);
    for (const t of batch) canonical.set(t, q.finalTitle.get(t) ?? t);
  }

  const slugs = new Set((await db.select({ slug: players.slug }).from(players)).map((p) => p.slug));
  await db.transaction(async (tx) => {
    for (const raw of unseen) {
      const title = canonical.get(raw)!;
      let playerId = known.get(title);
      if (playerId === undefined) {
        const name = title.replace(/\s*\([^)]*\)\s*$/, "").trim();
        let slug = slugify(name);
        if (slugs.has(slug)) slug = slugify(title);
        for (let n = 2; slugs.has(slug); n++) slug = `${slugify(name)}-${n}`;
        slugs.add(slug);
        const [p] = await tx.insert(players).values({ slug, name }).returning({ id: players.id });
        playerId = p!.id;
        await tx.insert(playerSourceIds).values({ source: "wikipedia", externalId: title, playerId }).onConflictDoNothing();
        known.set(title, playerId);
      }
      if (raw !== title) await tx.insert(playerSourceIds).values({ source: "wikipedia", externalId: raw, playerId }).onConflictDoNothing();
      known.set(raw, playerId);
    }
  });
  return known;
}

/**
 * Goal scorers for finished seasons from Wikipedia club-season articles. A team's
 * scorers for a match are stored only when they add up exactly to its goals in the
 * stored result; every match appears in two articles, so one can fill the other's gaps.
 */
export async function backfillScorers(ctx: RunContext, opts: ScorerOptions = {}) {
  const { db } = ctx;
  const from = opts.from ?? FIRST_PL_SEASON;
  const to = opts.to ?? currentSeasonStartYear() - 1;
  const client = new SourceClient(db, "wikipedia", { minIntervalMs: WIKI_MIN_INTERVAL_MS, ingestRunId: ctx.runId });
  const summary: Record<string, unknown>[] = [];
  const touched: number[] = [];

  try {
    const seasonRows = await db
      .select({ id: seasons.id, startYear: seasons.startYear, label: seasons.label, scorers: seasonCoverage.scorers })
      .from(seasons)
      .leftJoin(seasonCoverage, eq(seasonCoverage.seasonId, seasons.id))
      .where(and(gte(seasons.startYear, from), lte(seasons.startYear, to)))
      .orderBy(seasons.startYear);

    for (const season of seasonRows) {
      if (season.scorers && season.scorers !== "none" && !opts.force) continue;
      const r = await scoreSeason(ctx, client, season, { dryRun: opts.dryRun });
      if (!r) continue;
      summary.push(r.row);
      if (r.written !== null) touched.push(season.id);
    }

    if (touched.length) ctx.count({ rowsWritten: await rebuildPlayerSeasonGoals(db, touched) });
  } finally {
    ctx.count({ requests: client.stats.requests, cacheHits: client.stats.cacheHits });
    Object.assign(ctx.details, { from, to, dryRun: !!opts.dryRun, seasons: summary });
  }
  return summary;
}

export interface ScoreSeasonOptions {
  dryRun?: boolean;
  /** How old cached articles may be (default: never refetch). */
  maxAgeMs?: number;
  /** Stop (return null) when every article came from the cache: nothing can have changed. */
  onlyIfFetched?: boolean;
}

/**
 * Parse one season's club articles and store the scorers of every side whose list
 * adds up exactly to its goals (replacing that season's Wikipedia goal events).
 * Returns the season summary and the events written (null on a dry run).
 */
export async function scoreSeason(ctx: RunContext, client: SourceClient, season: { id: number; startYear: number; label: string }, opts: ScoreSeasonOptions = {}) {
  const { db } = ctx;
  const clubs = await db
    .select({ id: teams.id, slug: teams.slug })
    .from(teamSeasons)
    .innerJoin(teams, eq(teams.id, teamSeasons.teamId))
    .where(eq(teamSeasons.seasonId, season.id));
  const idBySlug = new Map(clubs.map((c) => [c.slug, c.id]));
  const dbMatches: DbMatch[] = (
    await db
      .select({ id: matches.id, home: matches.homeTeamId, away: matches.awayTeamId, date: matches.matchDate, hs: matches.homeScore, as: matches.awayScore })
      .from(matches)
      .where(and(eq(matches.seasonId, season.id), eq(matches.status, "finished")))
  ).map((m) => ({ ...m, hs: m.hs!, as: m.as! }));
  if (!clubs.length || !dbMatches.length) throw new Error(`${season.label}: no results stored; run backfill-results first`);

  const requestsBefore = client.stats.requests;
  const { articles, missing, requestKeys } = await fetchSeasonArticles(client, clubs, season.startYear, opts.maxAgeMs);
  if (opts.onlyIfFetched && client.stats.requests === requestsBefore) return null;

  // match id -> side -> candidate scorer lists
  const cands = new Map<number, Record<Side, Candidate[]>>();
  const offer = (matchId: number, side: Side, c: Candidate) => {
    const e = cands.get(matchId) ?? { home: [], away: [] };
    e[side].push(c);
    cands.set(matchId, e);
  };
  const perClub: Record<string, number> = {};
  for (const club of clubs) {
    const wt = articles.get(club.slug);
    if (!wt) continue;
    const parsed = parseClubSeasonArticle(wt, season.startYear, (n) => findTeam(n)?.slug === club.slug);
    let linked = 0;
    for (const pm of parsed) {
      const oppId = idBySlug.get(findTeam(pm.opponent)?.slug ?? "");
      if (oppId === undefined) continue;
      const link = linkToLeagueMatch(pm, club.id, oppId, dbMatches);
      if (!link) continue;
      linked++;
      const own: Side = link.clubIsHome ? "home" : "away";
      offer(link.match.id, own, { goals: pm.clubScorers, fromOwnArticle: true });
      if (pm.oppScorers) offer(link.match.id, own === "home" ? "away" : "home", { goals: pm.oppScorers, fromOwnArticle: false });
    }
    perClub[club.slug] = linked;
    if (process.env.DEBUG_SCORERS && linked < (clubs.length - 1) * 2) ctx.log(`  ${club.slug}: ${linked} league matches linked of ${(clubs.length - 1) * 2} (${parsed.length} parsed)`);
  }

  // Decide each side of each match.
  type Chosen = { match: DbMatch; side: Side; goals: WikiGoal[] };
  const chosen: Chosen[] = [];
  let sides = 0;
  let coveredSides = 0;
  let goalsTotal = 0;
  let goalsCredited = 0;
  for (const m of dbMatches) {
    for (const side of ["home", "away"] as const) {
      const g = side === "home" ? m.hs : m.as;
      sides++;
      goalsTotal += g;
      const pick = chooseSide(cands.get(m.id)?.[side] ?? [], g);
      if (pick) {
        coveredSides++;
        goalsCredited += g;
        if (pick.length) chosen.push({ match: m, side, goals: pick });
      }
    }
  }

  const targets = new Set(chosen.flatMap((c) => c.goals.filter((g) => g.linked).map((g) => g.player)));
  const withMinutes = chosen.flatMap((c) => c.goals).filter((g) => g.minute !== null).length;
  const creditedEvents = chosen.reduce((n, c) => n + c.goals.length, 0);
  const pct = (a: number, b: number) => (b ? Math.round((1000 * a) / b) / 10 : 100);
  const row = {
    season: season.label,
    articles: articles.size,
    missing: missing.join(",") || undefined,
    sidesCovered: `${pct(coveredSides, sides)}%`,
    goalsCredited: `${pct(goalsCredited, goalsTotal)}%`,
    withMinutes: `${pct(withMinutes, creditedEvents)}%`,
  };
  ctx.log(`${season.label}: ${articles.size}/${clubs.length} articles, sides ${row.sidesCovered}, goals credited ${row.goalsCredited}, minutes ${row.withMinutes}${missing.length ? `, missing: ${missing.join(", ")}` : ""}`);
  if (opts.dryRun) return { row, written: null, requestKeys };

  const playerIds = await resolvePlayers(db, client, targets, false);
  const events = chosen.flatMap(({ match, side, goals }) => {
    const team = side === "home" ? match.home : match.away;
    const other = side === "home" ? match.away : match.home;
    return goals.map((g) => ({
      matchId: match.id,
      type: g.ownGoal ? ("own_goal" as const) : g.penalty ? ("penalty_goal" as const) : ("goal" as const),
      teamId: g.ownGoal ? other : team,
      playerId: g.linked ? (playerIds.get(g.player) ?? null) : null,
      playerNameRaw: g.player,
      minute: g.minute,
      addedTime: g.addedTime,
      source: "wikipedia" as const,
    }));
  });

  const level = (a: number, b: number) => (b === 0 || a === b ? "full" : a === 0 ? "none" : "partial") as "full" | "none" | "partial";
  await db.transaction(async (tx) => {
    const ids = dbMatches.map((m) => m.id);
    await tx.delete(matchEvents).where(and(inArray(matchEvents.matchId, ids), eq(matchEvents.source, "wikipedia"), sql`${matchEvents.type} in ('goal','penalty_goal','own_goal')`));
    for (let i = 0; i < events.length; i += 1000) await tx.insert(matchEvents).values(events.slice(i, i + 1000));
    const cov = { scorers: level(coveredSides, sides), scorerMinutes: level(withMinutes, creditedEvents) };
    await tx.insert(seasonCoverage).values({ seasonId: season.id, ...cov }).onConflictDoUpdate({ target: seasonCoverage.seasonId, set: cov });
  });
  ctx.count({ rowsWritten: events.length });
  return { row, written: events.length, requestKeys };
}
