import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { parseEnv } from "node:util";
import { localTargets } from "./local-targets.mjs";

if (existsSync("supabase/.temp/project-ref")) throw new Error("Refusing linked project");

// Capture CLI output privately. Never inherit connection settings from the app.
const status = spawnSync("npx supabase status -o env", {
  shell: true,
  encoding: "utf8",
  windowsHide: true,
});
if (status.status !== 0) throw new Error("Local Supabase status failed");
const { DB_URL, API_URL, ANON_KEY } = parseEnv(status.stdout);
const { database, endpoint } = localTargets(DB_URL, API_URL);
if (!ANON_KEY) throw new Error("Local Supabase anon key missing");
console.log("Local Supabase:", database.host, endpoint.host);

const env = {
  ...process.env,
  ROOST_RLS_TARGET: "local-test",
  SUPABASE_DB_URL: DB_URL,
  VITE_SUPABASE_URL: API_URL,
  VITE_SUPABASE_ANON_KEY: ANON_KEY,
};
const suites = readdirSync("scripts").filter((file) => /^test-rls-[\w-]+\.mjs$/.test(file));
if (!suites.length) throw new Error("No RLS suites found");
for (const file of suites) {
  console.log(`$ node scripts/${file}`);
  const result = spawnSync(process.execPath, [`scripts/${file}`], {
    env,
    encoding: "utf8",
    windowsHide: true,
  });
  const output = [result.stdout, result.stderr].filter(Boolean).join("\n");
  const safe = [DB_URL, database.password, ANON_KEY].filter(Boolean)
    .reduce((text, value) => text.replaceAll(value, "[masked]"), output);
  console.log(safe.trimEnd());
  console.log(`exit ${result.status ?? "launch failed"}`);
  if (result.status !== 0) process.exitCode = 1;
}
