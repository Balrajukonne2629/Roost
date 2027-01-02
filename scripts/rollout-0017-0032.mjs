// One reviewed batch. No linked-project defaults and no partial-ledger repair.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import pg from "pg";

const actual = "jdfcbineunbxugyaddsc";
const dir = new URL("../supabase/migrations/", import.meta.url);
const digest = "8a8b8b70107e139c341ed4260a7650bccc8b86c06a7a5603da45090039eedad7";

function connection() {
  const mode = process.argv[2];
  const local = mode === "--rehearsal";
  if (process.argv.length !== 3 || (!local && mode !== `--apply=${actual}`)) {
    throw new Error("Explicit rollout target required");
  }
  const url = URL.parse(process.env.SUPABASE_DB_URL);
  const host = local ? "127.0.0.1" : `db.${actual}.supabase.co`;
  const port = local ? 56622 : 5432;
  if (!url || !["postgres:", "postgresql:"].includes(url.protocol) ||
      url.hostname !== host || url.port !== String(port) || url.pathname !== "/postgres" ||
      url.username !== "postgres" || !url.password || url.search || url.hash) {
    throw new Error("Database URL does not match the explicit rollout target");
  }
  return {
    host, port, database: "postgres", user: "postgres",
    password: decodeURIComponent(url.password),
    ssl: local ? false : { ca: readFileSync(process.env.ROOST_DB_CA), rejectUnauthorized: true },
    connectionTimeoutMillis: 10000,
    options: "-c lock_timeout=5s -c statement_timeout=60s -c idle_in_transaction_session_timeout=60s",
  };
}

function batch() {
  const files = readdirSync(dir).filter(f => f.endsWith(".sql")).sort();
  const sources = files.map(f => [f, readFileSync(new URL(f, dir), "utf8").replaceAll("\r\n", "\n")]);
  if (createHash("sha256").update(JSON.stringify(sources)).digest("hex") !== digest) {
    throw new Error("Migration set differs from the reviewed 0001-0032 files");
  }
  // 0022-0032 wrap themselves. Strip only those outer delimiters in memory.
  const pending = sources.slice(16).map(([file, source]) => {
    if (file < "0022") return [file, source];
    const body = /^begin;\n([\s\S]*)\ncommit;\s*$/.exec(source);
    if (!body) throw new Error("Unexpected transaction wrapper in " + file);
    return [file, body[1]];
  });
  return { files, pending };
}

async function run() {
  const config = connection();
  const { files, pending } = batch();
  const db = new pg.Client(config);
  let stage = "connect";
  try {
    await db.connect();
    console.log("Verified target", config.host, config.port);
    stage = "preflight";
    await db.query("BEGIN");
    await db.query("LOCK TABLE public.roost_migrations IN SHARE ROW EXCLUSIVE MODE");
    const ledger = async () => (await db.query(
      "SELECT version FROM public.roost_migrations ORDER BY version"
    )).rows.map(r => r.version);
    const matches = (rows, expected) =>
      rows.length === expected.length && rows.every((v, i) => v === expected[i]);
    const before = await ledger();
    if (matches(before, files)) {
      await db.query("ROLLBACK");
      console.log("Already at 0032. No changes.");
      return;
    }
    if (!matches(before, files.slice(0, 16))) throw new Error("Expected exact 0001-0016 ledger");
    await db.query("LOCK TABLE public.teams, public.team_members, public.live_status, public.session_events, public.study_sessions IN SHARE ROW EXCLUSIVE MODE");
    const risks = await db.query(`
      SELECT 1 FROM public.team_members m JOIN public.teams t ON t.id=m.team_id WHERE t.deleted_at IS NOT NULL
      UNION ALL SELECT 1 FROM public.live_status WHERE state <> 'idle'
      UNION ALL SELECT 1 FROM (
        SELECT DISTINCT ON (session_id) session_id,event_type
        FROM public.session_events ORDER BY session_id,seq DESC
      ) e WHERE event_type <> 'stop' AND NOT EXISTS (
        SELECT 1 FROM public.study_sessions s WHERE s.id=e.session_id
      ) LIMIT 1`);
    if (risks.rowCount) throw new Error("Review deleted-team memberships or open timers before rollout");
    for (const [file, sql] of pending) {
      stage = file;
      await db.query(sql);
      await db.query("INSERT INTO public.roost_migrations(version) VALUES ($1)", [file]);
      console.log("Staged", file);
    }
    stage = "ledger verification";
    if (!matches(await ledger(), files)) throw new Error("Unexpected final ledger");
    stage = "commit";
    await db.query("COMMIT");
    console.log("Committed 0017-0032 and ledger together.");
  } catch (error) {
    if (stage !== "connect") {
      const rollback = await db.query("ROLLBACK").catch(() => null);
      console.error(stage !== "commit" && rollback ? "Batch rolled back." : "Check ledger before retry.");
    }
    // Never dump a connection string, query text, row data or driver details.
    throw new Error(`${stage}: ${error.code || error.message}`);
  } finally {
    await db.end();
  }
}

run().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
