import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { competitions, seasons, teams } from "./core.ts";

/**
 * The teams a user follows, and from which season. A list rather than a column,
 * so second teams and other leagues need no schema change.
 *
 * user_id will reference Better Auth's user table once auth is added (Phase 3).
 */
export const userFollows = pgTable(
  "user_follows",
  {
    userId: text().notNull(),
    competitionId: integer()
      .notNull()
      .references(() => competitions.id),
    teamId: integer()
      .notNull()
      .references(() => teams.id),
    startSeasonId: integer()
      .notNull()
      .references(() => seasons.id),
    isPrimary: boolean().notNull().default(false),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.competitionId, t.teamId] }),
    // At most one primary team per user.
    uniqueIndex("user_follows_one_primary").on(t.userId).where(sql`${t.isPrimary}`),
    index().on(t.teamId),
  ],
);
