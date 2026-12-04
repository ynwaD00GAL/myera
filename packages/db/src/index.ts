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
