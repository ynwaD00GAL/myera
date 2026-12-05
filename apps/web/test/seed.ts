// Fills an EMPTY database with the fixture league, for the CI page check:
//   DATABASE_URL=postgres://... node test/seed.ts
// Refuses to touch a database that already has seasons, so it can't pollute real data.
import { sql } from "drizzle-orm";
import { createDb } from "@myera/db";
import { runMigrations } from "@myera/db/migrations";
import { seedFixture } from "./fixture.ts";

const db = createDb(undefined, { max: 1 });
try {
  await runMigrations(db);
  const { rows } = await db.execute<{ n: number }>(sql`select count(*)::int n from seasons`);
  if (rows[0]!.n > 0) throw new Error("this database already has seasons; the fixture only goes into an empty test database");
  await seedFixture(db);
  console.log("fixture league seeded");
} finally {
  await db.$client.end();
}
