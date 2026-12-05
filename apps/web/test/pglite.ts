import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { schema, type Db } from "@myera/db";
import { seedFixture } from "./fixture.ts";

/**
 * An in-memory Postgres (PGlite) with our migrations and the fixture league, installed
 * as the web app's database handle (src/lib/db.ts reads globalThis.myeraDb).
 */
export async function useFixtureDb() {
  const client = new PGlite();
  const db = drizzle({ client, schema, casing: "snake_case" });
  await migrate(db, { migrationsFolder: fileURLToPath(new URL("../../../packages/db/drizzle", import.meta.url)) });
  // Same query builder API as node-postgres; only the driver type differs.
  const handle = db as unknown as Db;
  const ids = await seedFixture(handle);
  (globalThis as unknown as { myeraDb?: Db }).myeraDb = handle;
  return { ids, close: () => client.close() };
}
