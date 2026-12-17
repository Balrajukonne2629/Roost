import { connectDb, listRepoMigrations } from "./db-common.mjs";

const repo = listRepoMigrations();
const client = await connectDb();
try {
  const { rows: tableCheck } = await client.query(
    "select to_regclass('public.roost_migrations') as tbl"
  );
  const hasTable = tableCheck[0]?.tbl !== null;

  let applied = [];
  if (hasTable) {
    const { rows } = await client.query("select version from public.roost_migrations order by version");
    applied = rows.map((r) => r.version);
  }

  const repoSet = new Set(repo);
  const appliedSet = new Set(applied);
  const unapplied = repo.filter((v) => !appliedSet.has(v));
  const extra = applied.filter((v) => !repoSet.has(v));

  if (unapplied.length > 0 || extra.length > 0) {
    if (unapplied.length > 0) console.error("Unapplied migrations:", unapplied.join(", "));
    if (extra.length > 0) console.error("Applied migrations missing from repo:", extra.join(", "));
    process.exitCode = 1;
  } else {
    console.log(`Verified ${repo.length} migration(s) match live database.`);
  }
} finally {
  await client.end();
}
