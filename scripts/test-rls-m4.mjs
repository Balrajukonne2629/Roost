import assert from "node:assert/strict";
import { connectDb } from "./db-common.mjs";
import { USERS, asUser, expectThrows, seedTestUsers } from "./rls-harness.mjs";

const client = await connectDb();
try {
  await client.query("begin");
  await seedTestUsers(client);

  const teamA = await asUser(client, USERS.alice, async () => {
    const { rows } = await client.query(
      "select * from public.create_team('Team Alpha', 'team-alpha')"
    );
    return rows[0];
  });
  await asUser(client, USERS.carol, async () => {
    await client.query("select * from public.create_team('Team Beta', 'team-beta')");
  });

  // Carol (Team B) cannot read Team A analytics or activity feed
  await asUser(client, USERS.carol, async () => {
    await expectThrows(
      client,
      () => client.query("select public.get_team_analytics_summary($1, 'UTC')", [teamA.id]),
      "cross-team analytics denied"
    );
    await expectThrows(
      client,
      () => client.query("select * from public.get_team_activity_feed($1, 20)", [teamA.id]),
      "cross-team feed denied"
    );
  });

  // Seed 50 members x 90 days of sessions for Team A and verify < 2000ms
  await client.query(
    `insert into public.study_sessions (id, user_id, team_id, subject, started_at, ended_at, focus_seconds)
     select
       gen_random_uuid(),
       $1,
       $2,
       'DBMS',
       now() - (d || ' days')::interval - interval '1 hour',
       now() - (d || ' days')::interval,
       3600
     from generate_series(0, 89) as d, generate_series(1, 50) as m`,
    [USERS.alice, teamA.id]
  );

  await asUser(client, USERS.alice, async () => {
    const t0 = Date.now();
    const { rows } = await client.query(
      "select public.get_team_analytics_summary($1, 'UTC') as summary",
      [teamA.id]
    );
    const elapsed = Date.now() - t0;
    const summary = rows[0].summary;
    assert.equal(summary.team_streak, 90);
    assert.ok(elapsed < 2000, `Analytics took ${elapsed}ms, expected < 2000ms`);
    console.log(`M4 analytics 50x90d benchmark passed in ${elapsed}ms (streak=${summary.team_streak}).`);
  });
} finally {
  await client.query("rollback").catch(() => {});
  await client.end();
}
