import fs from "node:fs";
import path from "node:path";
import { connectDb, listRepoMigrations } from "./db-common.mjs";

const client = await connectDb();
try {
  await client.query(`
    create table if not exists public.roost_migrations (
      version text primary key,
      applied_at timestamptz not null default now()
    );
  `);

  const { rows } = await client.query("select version from public.roost_migrations order by version");
  const applied = new Set(rows.map((r) => r.version));
  const files = listRepoMigrations();

  let count = 0;
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join("supabase/migrations", file), "utf8");
    await client.query("begin");
    try {
      await client.query(sql);
      await client.query("insert into public.roost_migrations (version) values ($1)", [file]);
      await client.query("commit");
      console.log(`Applied ${file}`);
      count++;
    } catch (err) {
      await client.query("rollback");
      throw err;
    }
  }
  console.log(count === 0 ? "All migrations already applied." : `Applied ${count} migration(s).`);
} finally {
  await client.end();
}
