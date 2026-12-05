import { and, eq, sql } from "drizzle-orm";
import { matches, seasons } from "@myera/db";
import { SourceClient, WIKI_MIN_INTERVAL_MS } from "@myera/sources";
import type { RunContext } from "../run.ts";
import { currentSeasonStartYear } from "../seasons.ts";
import { scoreSeason } from "./backfill-scorers.ts";
import { rebuildPlayerSeasonGoals } from "./rebuild-stats.ts";

/** Club articles are refetched when the cached copy is older than this. */
export const CURRENT_ARTICLE_MAX_AGE_MS = 3 * 60 * 60 * 1000;
/** Copies kept per article request (the cache would otherwise grow with every refresh). */
const KEEP_PAYLOADS = 2;

/**
 * Goal scorers for the season in progress, from the same Wikipedia club-season
 * articles as the backfill (and the same rule: a side's scorers count only when they
 * add up to its goals). Articles are refetched at most every 3 hours; when nothing
 * was refetched the run stops early, so calling it often is cheap.
 */
export async function syncCurrentScorers(ctx: RunContext, opts: { force?: boolean } = {}) {
  const { db } = ctx;
  const client = new SourceClient(db, "wikipedia", { minIntervalMs: WIKI_MIN_INTERVAL_MS, ingestRunId: ctx.runId });
  try {
    const [season] = await db
      .select({ id: seasons.id, startYear: seasons.startYear, label: seasons.label })
      .from(seasons)
      .where(eq(seasons.startYear, currentSeasonStartYear()));
    if (!season) {
      ctx.log("no current season stored");
      return null;
    }
    const [played] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(matches)
      .where(and(eq(matches.seasonId, season.id), eq(matches.status, "finished")));
    if (!played?.n) {
      ctx.log(`${season.label}: no finished matches yet`);
      return null;
    }

    const r = await scoreSeason(ctx, client, season, { maxAgeMs: opts.force ? 0 : CURRENT_ARTICLE_MAX_AGE_MS, onlyIfFetched: !opts.force });
    if (!r) {
      ctx.log(`${season.label}: articles unchanged since the last run`);
      return null;
    }
    ctx.count({ rowsWritten: await rebuildPlayerSeasonGoals(db, [season.id]) });

    // Keep only the latest copies of this season's article requests.
    const keys = [...new Set(r.requestKeys)];
    if (keys.length) {
      await db.execute(sql`
        delete from raw_payloads r using (
          select id, row_number() over (partition by request_key order by fetched_at desc) rn
          from raw_payloads where source = 'wikipedia' and request_key in (${sql.join(
            keys.map((k) => sql`${k}`),
            sql`, `,
          )})
        ) old
        where r.id = old.id and old.rn > ${KEEP_PAYLOADS}`);
    }
    Object.assign(ctx.details, r.row);
    return r.row;
  } finally {
    ctx.count({ requests: client.stats.requests, cacheHits: client.stats.cacheHits });
  }
}
