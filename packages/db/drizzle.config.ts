import { existsSync } from "node:fs";
import { defineConfig } from "drizzle-kit";

// The connection string lives in the repo-root .env (gitignored). Only `migrate`,
// `push` and `studio` need it; `generate` works offline from the schema.
if (!process.env.DATABASE_URL && existsSync("../../.env")) process.loadEnvFile("../../.env");

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema/index.ts",
  out: "./drizzle",
  casing: "snake_case",
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
  strict: true,
  verbose: true,
});
