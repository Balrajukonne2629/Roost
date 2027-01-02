import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { localTargets } from "./local-targets.mjs";

const MIGRATIONS_DIR = path.resolve("supabase/migrations");

export function listRepoMigrations() {
  if (!fs.existsSync(MIGRATIONS_DIR)) return [];
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

export async function connectDb() {
  const { database } = localTargets(process.env.SUPABASE_DB_URL, process.env.VITE_SUPABASE_URL);
  const client = new pg.Client({
    host: database.hostname === "[::1]" ? "::1" : database.hostname,
    port: Number(database.port || 5432),
    user: decodeURIComponent(database.username),
    password: decodeURIComponent(database.password),
    database: decodeURIComponent(database.pathname.slice(1)),
    ssl: false,
  });
  await client.connect();
  return client;
}
