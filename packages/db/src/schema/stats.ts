import {
  integer,
  pgTable,
  primaryKey,
  smallint,
  timestamp,
  index,
} from "drizzle-orm/pg-core";
import { players, seasons, teams } from "./core.ts";
import { coverageLevel, dataSource } from "./enums.ts";

/**
 * Precomputed per team per season, rebuilt from matches + points_adjustments.
 * "Your era" totals sum at most ~34 of these rows, so they need no extra fetching.
 */
export const teamSeasonStats = pgTable(
  "team_season_stats",
  {
    seasonId: integer()
      .notNull()
      .references(() => seasons.id),
    teamId: integer()
      .notNull()
      .references(() => teams.id),
    position: smallint(),
    played: smallint().notNull().default(0),
    won: smallint().notNull().default(0),
    drawn: smallint().notNull().default(0),
    lost: smallint().notNull().default(0),
    goalsFor: smallint().notNull().default(0),
    goalsAgainst: smallint().notNull().default(0),
    homeWon: smallint().notNull().default(0),
    homeDrawn: smallint().notNull().default(0),
    homeLost: smallint().notNull().default(0),
    awayWon: smallint().notNull().default(0),
    awayDrawn: smallint().notNull().default(0),
    awayLost: smallint().notNull().default(0),
    /** Sum of points_adjustments for this team and season (usually 0). */
    pointsAdjustment: smallint().notNull().default(0),
    /** Includes the adjustment. */
    points: smallint().notNull().default(0),
    computedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.seasonId, t.teamId] }), index().on(t.teamId)],
);

/**
 * Per player per team per season. Null means "not known for this season"
 * (see season_coverage), which the UI shows differently from zero.
 */
export const playerTeamSeasonStats = pgTable(
  "player_team_season_stats",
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
    appearances: smallint(),
    starts: smallint(),
    subAppearances: smallint(),
    minutesPlayed: integer(),
    goals: smallint(),
    penaltyGoals: smallint(),
    assists: smallint(),
    yellowCards: smallint(),
    redCards: smallint(),
    source: dataSource().notNull(),
    computedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.seasonId, t.teamId, t.playerId] }),
    index().on(t.playerId),
    index().on(t.teamId, t.seasonId),
  ],
);

/** What each season has, so the UI only shows stats that exist (tiered detail). */
export const seasonCoverage = pgTable("season_coverage", {
  seasonId: integer()
    .primaryKey()
    .references(() => seasons.id),
  results: coverageLevel().notNull().default("none"),
  scorers: coverageLevel().notNull().default("none"),
  scorerMinutes: coverageLevel().notNull().default("none"),
  assists: coverageLevel().notNull().default("none"),
  lineups: coverageLevel().notNull().default("none"),
  playerStats: coverageLevel().notNull().default("none"),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});
