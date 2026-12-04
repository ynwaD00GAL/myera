import { sql } from "drizzle-orm";
import {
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
import { dataSource, seasonStatus } from "./enums.ts";

const timestamps = {
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const competitions = pgTable("competitions", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  /** Short stable code, e.g. "PL". */
  code: text().notNull().unique(),
  name: text().notNull(),
  country: text().notNull(),
  ...timestamps,
});

export const seasons = pgTable(
  "seasons",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    competitionId: integer()
      .notNull()
      .references(() => competitions.id),
    /** 1992 for 1992-93. */
    startYear: smallint().notNull(),
    /** Display label, e.g. "1992-93". */
    label: text().notNull(),
    status: seasonStatus().notNull().default("upcoming"),
    /** Set when a finished season is frozen: the worker never fetches it again. */
    frozenAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex().on(t.competitionId, t.startYear)],
);

export const teams = pgTable("teams", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  /** URL slug, e.g. "manchester-united". */
  slug: text().notNull().unique(),
  name: text().notNull(),
  shortName: text(),
  /** Three-letter code, e.g. "MUN". */
  tla: text(),
  ...timestamps,
});

/** The clubs that took part in each season (20, or 22 before 1995-96). */
export const teamSeasons = pgTable(
  "team_seasons",
  {
    seasonId: integer()
      .notNull()
      .references(() => seasons.id),
    teamId: integer()
      .notNull()
      .references(() => teams.id),
  },
  (t) => [primaryKey({ columns: [t.seasonId, t.teamId] }), index().on(t.teamId)],
);

export const players = pgTable("players", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  slug: text().notNull().unique(),
  name: text().notNull(),
  fullName: text(),
  dateOfBirth: date(),
  nationality: text(),
  /** Broad position: GK, DF, MF, FW. */
  position: text(),
  ...timestamps,
});

/** Current squads for v1; history comes later from the same table. */
export const squadMemberships = pgTable(
  "squad_memberships",
  {
    seasonId: integer()
      .notNull()
      .references(() => seasons.id),
    teamId: integer()
      .notNull()
      .references(() => teams.id),
    playerId: integer()
      .notNull()
      .references(() => players.id),
    shirtNumber: smallint(),
    position: text(),
    source: dataSource().notNull(),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.seasonId, t.teamId, t.playerId] }), index().on(t.playerId)],
);

/**
 * Map each source's own identifiers to ours, e.g. ("openfootball", "Man Utd") or
 * ("espn", "360"). One source id points at exactly one of our rows.
 */
export const teamSourceIds = pgTable(
  "team_source_ids",
  {
    source: dataSource().notNull(),
    externalId: text().notNull(),
    teamId: integer()
      .notNull()
      .references(() => teams.id),
  },
  (t) => [primaryKey({ columns: [t.source, t.externalId] }), index().on(t.teamId)],
);

export const playerSourceIds = pgTable(
  "player_source_ids",
  {
    source: dataSource().notNull(),
    /** For Wikipedia this is the article title, which is stable and unique. */
    externalId: text().notNull(),
    playerId: integer()
      .notNull()
      .references(() => players.id),
  },
  (t) => [primaryKey({ columns: [t.source, t.externalId] }), index().on(t.playerId)],
);

export const pointsAdjustments = pgTable(
  "points_adjustments",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    seasonId: integer()
      .notNull()
      .references(() => seasons.id),
    teamId: integer()
      .notNull()
      .references(() => teams.id),
    /** Usually negative, e.g. -10 for Portsmouth 2009-10. */
    points: smallint().notNull(),
    reason: text().notNull(),
    ...timestamps,
  },
  (t) => [index().on(t.seasonId, t.teamId), check("points_nonzero", sql`${t.points} <> 0`)],
);
