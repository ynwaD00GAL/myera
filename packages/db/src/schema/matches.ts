import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { players, seasons, teams } from "./core.ts";
import { dataSource, matchEventType, matchStatus } from "./enums.ts";

export const matches = pgTable(
  "matches",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    seasonId: integer()
      .notNull()
      .references(() => seasons.id),
    matchday: smallint(),
    /** Local (UK) calendar date. Always known, even for 1990s matches. */
    matchDate: date().notNull(),
    /** Exact kick-off, when a source provides it. */
    kickoffAt: timestamp({ withTimezone: true }),
    homeTeamId: integer()
      .notNull()
      .references(() => teams.id),
    awayTeamId: integer()
      .notNull()
      .references(() => teams.id),
    status: matchStatus().notNull().default("scheduled"),
    homeScore: smallint(),
    awayScore: smallint(),
    homeHalfTimeScore: smallint(),
    awayHalfTimeScore: smallint(),
    venue: text(),
    attendance: integer(),
    referee: text(),
    /** Set once the match is final and confirmed; the worker stops refetching it. */
    frozenAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    // In a league season each pairing happens exactly once: the natural dedupe key.
    uniqueIndex().on(t.seasonId, t.homeTeamId, t.awayTeamId),
    index().on(t.homeTeamId, t.matchDate),
    index().on(t.awayTeamId, t.matchDate),
    index().on(t.matchDate),
    check("different_teams", sql`${t.homeTeamId} <> ${t.awayTeamId}`),
    check(
      "finished_has_score",
      sql`${t.status} <> 'finished' OR (${t.homeScore} IS NOT NULL AND ${t.awayScore} IS NOT NULL)`,
    ),
  ],
);

export const matchSourceIds = pgTable(
  "match_source_ids",
  {
    source: dataSource().notNull(),
    externalId: text().notNull(),
    matchId: integer()
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.source, t.externalId] }), index().on(t.matchId)],
);

/** Goals and cards. Substitutions live on appearances (sub_on / sub_off minutes). */
export const matchEvents = pgTable(
  "match_events",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    matchId: integer()
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    type: matchEventType().notNull(),
    /** The player's own team (for an own goal, the goal counts for the opponent). */
    teamId: integer()
      .notNull()
      .references(() => teams.id),
    /** Null when the source name hasn't been matched to a player yet. */
    playerId: integer().references(() => players.id),
    /** Name exactly as the source wrote it, kept for matching and auditing. */
    playerNameRaw: text(),
    assistPlayerId: integer().references(() => players.id),
    /** Null for older sources that list scorers without minutes. */
    minute: smallint(),
    /** Stoppage-time minutes, e.g. 90+3 is minute 90, addedTime 3. */
    addedTime: smallint(),
    source: dataSource().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index().on(t.matchId),
    index().on(t.playerId),
    index().on(t.teamId, t.type),
    check("player_known", sql`${t.playerId} IS NOT NULL OR ${t.playerNameRaw} IS NOT NULL`),
  ],
);

/** Lineups and minutes (2001-02 onward, from the ESPN backfill). */
export const appearances = pgTable(
  "appearances",
  {
    matchId: integer()
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    playerId: integer()
      .notNull()
      .references(() => players.id),
    teamId: integer()
      .notNull()
      .references(() => teams.id),
    started: boolean().notNull(),
    shirtNumber: smallint(),
    position: text(),
    minutesPlayed: smallint(),
    subOnMinute: smallint(),
    subOffMinute: smallint(),
    /** Assists in this match (ESPN player stats, 2002-03 on). */
    assists: smallint(),
    source: dataSource().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.playerId] }),
    index().on(t.playerId),
    index().on(t.teamId),
  ],
);
