import { runMigrations, type Db } from "@myera/db";
import { backfillResults } from "./jobs/backfill-results.ts";
import { seed } from "./jobs/seed.ts";
import { withIngestRun } from "./run.ts";
import { nextDailyRun } from "./schedule.ts";

/**
 * Long-running mode for the container. On start: migrate, then run the daily jobs
 * once. Then repeat them every day at WORKER_DAILY_AT (UTC, default 04:00).
 *
 * Daily jobs today: `seed` (moves the season on in July) and `backfill-results`,
 * which only fetches seasons that aren't frozen yet, so normally it makes no
 * requests at all. A failed job is logged in ingest_runs and retried next day.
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
    } catch (e) {
      console.error("[serve] daily jobs failed:", e instanceof Error ? e.message : e);
    }
  };

  await daily();
  while (!stopping) {
    const next = nextDailyRun(dailyAt);
    console.log(`[serve] next run at ${next.toISOString()}`);
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, next.getTime() - Date.now());
      wake = () => {
        clearTimeout(timer);
        resolve();
      };
    });
    if (!stopping) await daily();
  }
}
