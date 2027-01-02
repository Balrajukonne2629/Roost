import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { parseEnv } from "node:util";
import pg from "pg";

// Never load .env or use a linked project URL for destructive RLS fixtures.
export async function connectLocalDb() {
  if (existsSync("supabase/.temp/project-ref")) throw new Error("Refusing linked project");
  const status = execSync("npx supabase status -o env", {
    stdio: ["ignore", "pipe", "ignore"],
    encoding: "utf8",
    windowsHide: true,
  });
  const { DB_URL, API_URL } = parseEnv(status);
  const db = new URL(DB_URL);
  if (db.protocol !== "postgresql:" || db.host !== "127.0.0.1:54322" ||
      db.pathname !== "/postgres" || db.search || db.hash ||
      new URL(API_URL).origin !== "http://127.0.0.1:54321") {
    throw new Error("Expected the local Roost Supabase stack");
  }
  const client = new pg.Client({
    host: db.hostname,
    port: Number(db.port),
    database: "postgres",
    user: decodeURIComponent(db.username),
    password: decodeURIComponent(db.password),
    ssl: false,
  });
  await client.connect();
  console.log("Local Supabase:", db.host);
  return client;
}
