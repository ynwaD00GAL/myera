// Applies any pending migrations from ./drizzle. Safe to run repeatedly.
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createDb } from "./index.ts";

const db = createDb(undefined, { max: 1 });
try {
  await migrate(db, { migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)) });
  console.log("migrations applied");
} finally {
  await db.$client.end();
}
