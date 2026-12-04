import {
  bigint,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { dataSource, ingestStatus } from "./enums.ts";

/**
 * Every outside response, stored once. Parsers read from here, so fixing a parser
 * never means downloading again. A refetch that returns identical bytes is not
 * stored twice (same source + request key + hash).
 */
export const rawPayloads = pgTable(
  "raw_payloads",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    source: dataSource().notNull(),
    /** Stable identity of the request (normally the URL without secrets). */
    requestKey: text().notNull(),
    url: text().notNull(),
    httpStatus: smallint().notNull(),
    contentType: text(),
    etag: text(),
    lastModified: text(),
    /** SHA-256 of body, hex. */
    contentHash: text().notNull(),
    body: text().notNull(),
    fetchedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    ingestRunId: integer().references(() => ingestRuns.id),
  },
  (t) => [
    uniqueIndex().on(t.source, t.requestKey, t.contentHash),
    index().on(t.source, t.requestKey, t.fetchedAt.desc()),
  ],
);

/** One row per worker job run: what ran, how many outside calls, and errors. */
export const ingestRuns = pgTable(
  "ingest_runs",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    job: text().notNull(),
    status: ingestStatus().notNull().default("running"),
    startedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp({ withTimezone: true }),
    requestsMade: integer().notNull().default(0),
    cacheHits: integer().notNull().default(0),
    rowsWritten: integer().notNull().default(0),
    error: text(),
    details: jsonb().$type<Record<string, unknown>>(),
  },
  (t) => [index().on(t.job, t.startedAt.desc())],
);
