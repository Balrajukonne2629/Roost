import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const MIGRATIONS_DIR = path.resolve("supabase/migrations");

export function loadDbUrl() {
  if (fs.existsSync(".env")) process.loadEnvFile(".env");
  const url = process.env.SUPABASE_DB_URL;
  if (!url) throw new Error("Missing SUPABASE_DB_URL in environment or .env");
  return url;
}

export function listRepoMigrations() {
  if (!fs.existsSync(MIGRATIONS_DIR)) return [];
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

export async function connectDb() {
  const client = new pg.Client({
    connectionString: loadDbUrl(),
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();
  return client;
}
