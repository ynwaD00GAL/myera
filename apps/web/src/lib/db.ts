import { createDb, type Db } from "@myera/db";

// One pool per server process (kept on globalThis so dev hot-reloads don't open new pools).
const g = globalThis as unknown as { myeraDb?: Db };

export function db(): Db {
  g.myeraDb ??= createDb(process.env.DATABASE_URL, { max: 5 });
  return g.myeraDb;
}
