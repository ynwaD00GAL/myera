// Applies any pending migrations from ./drizzle. Safe to run repeatedly.
import { createDb } from "./index.ts";
import { runMigrations } from "./migrations.ts";

const db = createDb(undefined, { max: 1 });
try {
  await runMigrations(db);
  console.log("migrations applied");
} finally {
  await db.$client.end();
}
