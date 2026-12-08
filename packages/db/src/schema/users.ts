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

const tz = { withTimezone: true } as const;
const created = () => timestamp(tz).notNull().defaultNow();
const updated = () =>
  timestamp(tz)
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

// Better Auth's four core tables (models user, session, account, verification), with
// plural table names. Field names must match what Better Auth expects; see
// apps/web/src/lib/auth.ts for the mapping.

export const users = pgTable("users", {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  createdAt: created(),
  updatedAt: updated(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: text().primaryKey(),
    expiresAt: timestamp(tz).notNull(),
    token: text().notNull().unique(),
    createdAt: created(),
    updatedAt: updated(),
    ipAddress: text(),
    userAgent: text(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [index().on(t.userId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: text().primaryKey(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: timestamp(tz),
    refreshTokenExpiresAt: timestamp(tz),
    scope: text(),
    /** Password hash (email + password accounts only). */
    password: text(),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [index().on(t.userId)],
);

export const verifications = pgTable(
  "verifications",
  {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: timestamp(tz).notNull(),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [index().on(t.identifier)],
);

/**
 * The teams a user follows, and from which season. A list rather than a column,
 * so second teams and other leagues need no schema change.
 */
export const userFollows = pgTable(
  "user_follows",
  {
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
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
