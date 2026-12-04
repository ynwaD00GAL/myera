import { eq } from "drizzle-orm";
import { ingestRuns, type Db } from "@myera/db";

export interface RunContext {
  db: Db;
  runId: number;
  /** Add to the counters saved on the ingest_runs row. */
  count: (c: { requests?: number; cacheHits?: number; rowsWritten?: number }) => void;
  details: Record<string, unknown>;
  log: (msg: string) => void;
}

/** Runs a job and records it in ingest_runs (status, outside calls, rows, error). */
export async function withIngestRun<T>(db: Db, job: string, fn: (ctx: RunContext) => Promise<T>): Promise<T> {
  const [run] = await db.insert(ingestRuns).values({ job }).returning({ id: ingestRuns.id });
  const totals = { requestsMade: 0, cacheHits: 0, rowsWritten: 0 };
  const ctx: RunContext = {
    db,
    runId: run!.id,
    details: {},
    count: (c) => {
      totals.requestsMade += c.requests ?? 0;
      totals.cacheHits += c.cacheHits ?? 0;
      totals.rowsWritten += c.rowsWritten ?? 0;
    },
    log: (msg) => console.log(`[${job}] ${msg}`),
  };
  try {
    const result = await fn(ctx);
    await db
      .update(ingestRuns)
      .set({ status: "ok", finishedAt: new Date(), ...totals, details: ctx.details })
      .where(eq(ingestRuns.id, ctx.runId));
    return result;
  } catch (e) {
    await db
      .update(ingestRuns)
      .set({
        status: "failed",
        finishedAt: new Date(),
        ...totals,
        details: ctx.details,
        error: e instanceof Error ? (e.stack ?? e.message) : String(e),
      })
      .where(eq(ingestRuns.id, ctx.runId));
    throw e;
  }
}
