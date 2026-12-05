// MyEra worker: the only part of MyEra that calls outside data sources.
// Usage: node src/cli.ts <command> [--from=1992] [--to=2025] [--force] [--dry-run]
//   migrate           apply database migrations
//   seed              competition, seasons, clubs, points deductions
//   backfill-results  finished seasons' results from openfootball (then frozen)
//   backfill-scorers  finished seasons' goal scorers from Wikipedia
//   backfill-appearances  league appearances per player from the same articles
//   backfill-lineups [--max-requests N]  lineups and minutes from ESPN (2001-02 on; slow: 1 request / 3 s)
//   backfill-match-details  assists and bookings from cached ESPN summaries (no requests)
//   sync-current [--live]  current season from football-data.org (needs FOOTBALL_DATA_TOKEN)
//   sync-current-scorers [--force]  current-season goal scorers from Wikipedia (articles refetched at most every 3 h)
//   rebuild-stats     recompute every season's table from stored matches
//   setup             migrate + seed + backfill-results + backfill-scorers + backfill-appearances + sync-current(-scorers)
//   serve             container mode: migrate, then run the daily jobs on a schedule
import { parseArgs } from "node:util";
import { createDb } from "@myera/db";
import { runMigrations } from "@myera/db/migrations";
import { backfillResults } from "./jobs/backfill-results.ts";
import { backfillScorers } from "./jobs/backfill-scorers.ts";
import { backfillAppearances } from "./jobs/backfill-appearances.ts";
import { syncCurrentSeason } from "./jobs/sync-current.ts";
import { syncCurrentScorers } from "./jobs/sync-current-scorers.ts";
import { backfillLineups } from "./jobs/backfill-lineups.ts";
import { backfillMatchDetails } from "./jobs/match-details.ts";
import { allSeasonIds, rebuildTeamSeasonStats } from "./jobs/rebuild-stats.ts";
import { seed } from "./jobs/seed.ts";
import { withIngestRun } from "./run.ts";
import { serve } from "./serve.ts";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    from: { type: "string" },
    to: { type: "string" },
    force: { type: "boolean", default: false },
    "dry-run": { type: "boolean", default: false },
    live: { type: "boolean", default: false },
    "max-requests": { type: "string" },
  },
});
const command = positionals[0];
const num = (v: string | undefined) => (v === undefined ? undefined : Number(v));
const backfillOpts = { from: num(values.from), to: num(values.to), force: values.force, dryRun: values["dry-run"] };

const COMMANDS = ["migrate", "seed", "backfill-results", "backfill-scorers", "backfill-appearances", "backfill-lineups", "backfill-match-details", "sync-current", "sync-current-scorers", "rebuild-stats", "setup", "serve"];
if (!command || !COMMANDS.includes(command)) {
  console.error(`unknown command: ${command ?? "(none)"}
commands: ${COMMANDS.join(" | ")}`);
  process.exit(2);
}

const db = createDb();
try {
  switch (command) {
    case "migrate":
      await runMigrations(db);
      console.log("migrations applied");
      break;
    case "seed":
      console.log("seeded", await seed(db));
      break;
    case "backfill-results":
      await withIngestRun(db, "backfill-results", (ctx) => backfillResults(ctx, backfillOpts));
      break;
    case "backfill-scorers":
      await withIngestRun(db, "backfill-scorers", (ctx) => backfillScorers(ctx, backfillOpts));
      break;
    case "backfill-appearances":
      await withIngestRun(db, "backfill-appearances", (ctx) => backfillAppearances(ctx, backfillOpts));
      break;
    case "backfill-lineups":
      await withIngestRun(db, "backfill-lineups", (ctx) => backfillLineups(ctx, { ...backfillOpts, maxRequests: num(values["max-requests"]) }));
      break;
    case "backfill-match-details":
      await withIngestRun(db, "backfill-match-details", (ctx) => backfillMatchDetails(ctx, { from: num(values.from), to: num(values.to) }));
      break;
    case "sync-current":
      await withIngestRun(db, "sync-current", (ctx) => syncCurrentSeason(ctx, { mode: values.live ? "live" : "full" }));
      break;
    case "sync-current-scorers":
      await withIngestRun(db, "sync-current-scorers", (ctx) => syncCurrentScorers(ctx, { force: values.force }));
      break;
    case "rebuild-stats":
      await withIngestRun(db, "rebuild-stats", async (ctx) =>
        ctx.count({ rowsWritten: await rebuildTeamSeasonStats(db, await allSeasonIds(db)) }),
      );
      break;
    case "setup":
      await runMigrations(db);
      console.log("seeded", await seed(db));
      await withIngestRun(db, "backfill-results", (ctx) => backfillResults(ctx, backfillOpts));
      await withIngestRun(db, "backfill-scorers", (ctx) => backfillScorers(ctx, backfillOpts));
      await withIngestRun(db, "backfill-appearances", (ctx) => backfillAppearances(ctx, backfillOpts));
      await withIngestRun(db, "sync-current", (ctx) => syncCurrentSeason(ctx));
      await withIngestRun(db, "sync-current-scorers", (ctx) => syncCurrentScorers(ctx));
      break;
    case "serve":
      await serve(db);
      break;
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  await db.$client.end();
}
