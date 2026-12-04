import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema/index.ts";

export * from "./schema/index.ts";
export { schema };

export type Db = NodePgDatabase<typeof schema> & { $client: pg.Pool };

/**
 * Create a database handle. Column names are written camelCase in TypeScript and
 * stored snake_case in Postgres (`casing` must match drizzle.config.ts).
 */
export function createDb(
  url: string | undefined = process.env.DATABASE_URL,
  options: { max?: number } = {},
): Db {
  if (!url) throw new Error("DATABASE_URL is not set");
  const pool = new pg.Pool({ connectionString: url, max: options.max ?? 5 });
  return drizzle({ client: pool, schema, casing: "snake_case" });
}

/** Apply pending migrations from packages/db/drizzle. Safe to run repeatedly. */
export async function runMigrations(db: Db): Promise<void> {
  const { migrate } = await import("drizzle-orm/node-postgres/migrator");
  const { fileURLToPath } = await import("node:url");
  await migrate(db, { migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)) });
}
