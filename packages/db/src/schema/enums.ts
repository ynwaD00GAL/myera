import { pgEnum } from "drizzle-orm/pg-core";

/** Where a row (or an external id) came from. Add new sources with a migration. */
export const dataSource = pgEnum("data_source", [
  "openfootball",
  "wikipedia",
  "espn",
  "football_data_org",
  "football_data_co_uk",
  "manual",
]);

export const seasonStatus = pgEnum("season_status", ["upcoming", "current", "finished"]);

export const matchStatus = pgEnum("match_status", [
  "scheduled",
  "live",
  "finished",
  "postponed",
  "abandoned",
  "cancelled",
]);

/**
 * team_id on a match_events row is always the player's own team.
 * For an own_goal the goal therefore counts for the *other* team.
 */
export const matchEventType = pgEnum("match_event_type", [
  "goal",
  "penalty_goal",
  "own_goal",
  "penalty_miss",
  "yellow_card",
  "second_yellow",
  "red_card",
]);

/** How complete a kind of data is for one season (drives what the UI shows). */
export const coverageLevel = pgEnum("coverage_level", ["none", "partial", "full"]);

export const ingestStatus = pgEnum("ingest_status", ["running", "ok", "failed"]);
