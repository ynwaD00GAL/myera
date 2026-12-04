// Prints which database we reached and its tables (never prints credentials).
import { sql } from "drizzle-orm";
import { createDb } from "./index.ts";

const db = createDb(undefined, { max: 1 });
try {
  const who = await db.execute<{ db: string; usr: string }>(
    sql`select current_database() as db, current_user as usr`,
  );
  const tables = await db.execute<{ name: string }>(sql`
    select tablename as name from pg_tables where schemaname = 'public' order by tablename`);
  console.log(`connected to ${who.rows[0]?.db} as ${who.rows[0]?.usr}; ${tables.rows.length} tables`);
  for (const t of tables.rows) console.log(`  ${t.name}`);
} finally {
  await db.$client.end();
}
