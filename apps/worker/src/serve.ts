import type { Db } from "@myera/db";
import { runMigrations } from "@myera/db/migrations";
import { backfillResults } from "./jobs/backfill-results.ts";
import { backfillScorers } from "./jobs/backfill-scorers.ts";
import { backfillAppearances } from "./jobs/backfill-appearances.ts";
import { backfillLineups } from "./jobs/backfill-lineups.ts";
import { seed } from "./jobs/seed.ts";
import { nextPoll, syncCurrentSeason } from "./jobs/sync-current.ts";
import { syncCurrentScorers } from "./jobs/sync-current-scorers.ts";
import { withIngestRun } from "./run.ts";
import { nextDailyRun } from "./schedule.ts";

/**
 * Long-running mode for the container. On start: migrate, then run the daily jobs
 * once. Then repeat them every day at WORKER_DAILY_AT (UTC, default 04:00).
 *
 * Daily jobs today: `seed` (moves the season on in July), `backfill-results` and
 * `backfill-scorers`, `backfill-appearances` and `backfill-lineups` (ESPN, at most 1,200 requests a
 * day), which only fetch seasons not yet loaded, so normally they make no requests at all. A failed job is logged in ingest_runs and retried next day.
 *
 * In between, the current season is synced from football-data.org (if FOOTBALL_DATA_TOKEN
 * is set): every 2 minutes while matches are on, before each kick-off, and a full sync
 * (all fixtures + standings check) at least every 6 hours, each followed by the current
 * season's goal scorers from Wikipedia (articles refetched only if over 3 hours old).
 */
export async function serve(db: Db, dailyAt = process.env.WORKER_DAILY_AT ?? "04:00"): Promise<void> {
  nextDailyRun(dailyAt); // validate early
  let stopping = false;
  let wake: (() => void) | undefined;
  const stop = (signal: string) => {
    console.log(`[serve] ${signal} received, stopping`);
    stopping = true;
    wake?.();
  };
  process.once("SIGTERM", () => stop("SIGTERM"));
  process.once("SIGINT", () => stop("SIGINT"));

  await runMigrations(db);
  console.log("[serve] migrations applied");

  const daily = async () => {
    try {
      console.log("[serve] seeded", await seed(db));
      await withIngestRun(db, "backfill-results", (ctx) => backfillResults(ctx));
      await withIngestRun(db, "backfill-scorers", (ctx) => backfillScorers(ctx));
      await withIngestRun(db, "backfill-appearances", (ctx) => backfillAppearances(ctx));
      // At most ~1 hour of ESPN requests a day; a long backfill continues the next day.
      await withIngestRun(db, "backfill-lineups", (ctx) => backfillLineups(ctx, { maxRequests: 1200 }));
    } catch (e) {
      console.error("[serve] daily jobs failed:", e instanceof Error ? e.message : e);
    }
  };

  const current = async (mode: "live" | "full") => {
    try {
      await withIngestRun(db, "sync-current", (ctx) => syncCurrentSeason(ctx, { mode }));
    } catch (e) {
      console.error("[serve] current-season sync failed:", e instanceof Error ? e.message : e);
    }
    // Scorers after each full sync: Wikipedia articles are refetched at most every 3 hours.
    if (mode === "full") {
      try {
        await withIngestRun(db, "sync-current-scorers", (ctx) => syncCurrentScorers(ctx));
      } catch (e) {
        console.error("[serve] current-season scorers failed:", e instanceof Error ? e.message : e);
      }
    }
  };

  await daily();
  await current("full");
  let nextDaily = nextDailyRun(dailyAt);
  let poll = await nextPoll(db);
  console.log(`[serve] next daily run at ${nextDaily.toISOString()}`);
  while (!stopping) {
    const at = Math.min(nextDaily.getTime(), poll.at.getTime());
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, Math.max(0, at - Date.now()));
      wake = () => {
        clearTimeout(timer);
        resolve();
      };
    });
    if (stopping) break;
    if (Date.now() >= nextDaily.getTime()) {
      await daily();
      nextDaily = nextDailyRun(dailyAt);
      console.log(`[serve] next daily run at ${nextDaily.toISOString()}`);
    }
    if (Date.now() >= poll.at.getTime()) await current(poll.mode);
    poll = await nextPoll(db).catch(() => ({ at: new Date(Date.now() + 10 * 60_000), mode: "full" as const }));
  }
}
