import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { Db } from "./index.ts";

/**
 * Apply pending migrations from packages/db/drizzle. Safe to run repeatedly.
 * Kept out of the main entry point: bundlers (the web app) would try to bundle the folder.
 */
export async function runMigrations(db: Db): Promise<void> {
  await migrate(db, { migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)) });
}
