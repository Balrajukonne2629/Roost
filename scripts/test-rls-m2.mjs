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
  const teamB = await asUser(client, USERS.carol, async () => {
    const { rows } = await client.query(
      "select * from public.create_team('Team Beta', 'team-beta')"
    );
    return rows[0];
  });

  const reqBob = await asUser(client, USERS.bob, async () => {
    const { rows } = await client.query("select * from public.request_to_join_team($1)", [
      teamA.join_code,
    ]);
    return rows[0];
  });
  await asUser(client, USERS.alice, async () => {
    await client.query("select public.review_join_request($1, true)", [reqBob.id]);
  });

  // 1. Activities: unique normalized_key per team, allowed across teams
  const actA = await asUser(client, USERS.bob, async () => {
    const { rows } = await client.query(
      "insert into public.activities (team_id, user_id, name, normalized_key) values ($1, $2, 'DBMS', 'dbms') returning *",
      [teamA.id, USERS.bob]
    );
    return rows[0];
  });
  await asUser(client, USERS.alice, async () => {
    await expectThrows(
      client,
      () =>
        client.query(
          "insert into public.activities (team_id, user_id, name, normalized_key) values ($1, $2, 'dbms', 'dbms')",
          [teamA.id, USERS.alice]
        ),
      "duplicate normalized_key in same team"
    );
  });
  await asUser(client, USERS.carol, async () => {
    await client.query(
      "insert into public.activities (team_id, user_id, name, normalized_key) values ($1, $2, 'DBMS', 'dbms')",
      [teamB.id, USERS.carol]
    );
  });

  // 2. Session events: owner-only SELECT (teammates and Team B cannot read), duplicate seq fails
  const sessId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  await asUser(client, USERS.bob, async () => {
    await client.query(
      "insert into public.session_events (session_id, user_id, team_id, event_type, subject, activity_id, seq) values ($1, $2, $3, 'start', 'DBMS', $4, 0)",
      [sessId, USERS.bob, teamA.id, actA.id]
    );
    const { rows: ownEvs } = await client.query("select session_id from public.session_events");
    assert.deepEqual(
      ownEvs.map((r) => r.session_id),
      [sessId]
    );
    await expectThrows(
      client,
      () =>
        client.query(
          "insert into public.session_events (session_id, user_id, team_id, event_type, subject, activity_id, seq) values ($1, $2, $3, 'break', 'DBMS', $4, 0)",
          [sessId, USERS.bob, teamA.id, actA.id]
        ),
      "duplicate session_events (session_id, seq)"
    );
  });
  await asUser(client, USERS.alice, async () => {
    const { rows } = await client.query("select session_id from public.session_events");
    assert.equal(rows.length, 0, "teammate must not read another user's session_events");
  });
  await asUser(client, USERS.carol, async () => {
    const { rows } = await client.query("select session_id from public.session_events");
    assert.equal(rows.length, 0);
  });

  // 2b. live_status: teammate reads, stranger cannot, no cross-user write/delete, immutable team_id, non-member blocked, member delete cleans up
  await asUser(client, USERS.bob, async () => {
    const { rows } = await client.query(
      "insert into public.live_status (user_id, team_id, state, activity_id) values ($1, $2, 'studying', $3) returning *",
      [USERS.bob, teamA.id, actA.id]
    );
    assert.equal(rows[0].activity_name, "DBMS", "activity_name copied from team activities");
  });
  await asUser(client, USERS.alice, async () => {
    const { rows } = await client.query("select user_id, state, activity_name from public.live_status");
    assert.equal(rows.length, 1);
    assert.equal(rows[0].user_id, USERS.bob);
    assert.equal(rows[0].activity_name, "DBMS");

    const { rowCount: updOthers } = await client.query(
      "update public.live_status set state = 'idle' where user_id = $1",
      [USERS.bob]
    );
    assert.equal(updOthers, 0, "teammate cannot update another member's live_status");
    const { rowCount: delOthers } = await client.query(
      "delete from public.live_status where user_id = $1",
      [USERS.bob]
    );
    assert.equal(delOthers, 0, "teammate cannot delete another member's live_status");
  });
  await asUser(client, USERS.carol, async () => {
    const { rows } = await client.query("select user_id from public.live_status");
    assert.equal(rows.length, 0, "stranger from another team cannot read live_status");
    await expectThrows(
      client,
      () =>
        client.query(
          "insert into public.live_status (user_id, team_id, state, activity_name) values ($1, $2, 'studying', 'Hack')",
          [USERS.carol, teamA.id]
        ),
      "non-member cannot insert live_status for another team"
    );
  });
  await asUser(client, USERS.bob, async () => {
    await expectThrows(
      client,
      () =>
        client.query("update public.live_status set team_id = $1 where user_id = $2", [
          teamB.id,
          USERS.bob,
        ]),
      "owner cannot move live_status row to another team"
    );
  });

  // 3. Study sessions & notes: strictly owner-only (admins cannot read/edit/delete)
  await asUser(client, USERS.bob, async () => {
    await client.query(
      `insert into public.study_sessions (id, user_id, team_id, activity_id, subject, started_at, ended_at, focus_seconds, break_seconds, break_count, notes)
       values ($1, $2, $3, $4, 'DBMS', now() - interval '1 hour', now(), 3600, 0, 0, 'secret note')`,
      [sessId, USERS.bob, teamA.id, actA.id]
    );
  });
  await asUser(client, USERS.alice, async () => {
    const { rows } = await client.query("select id from public.study_sessions");
    assert.equal(rows.length, 0, "admin must not read member study_sessions or notes");
    const { rowCount } = await client.query(
      "delete from public.study_sessions where id = $1",
      [sessId]
    );
    assert.equal(rowCount, 0, "admin must not delete member session");
  });

  // 4. Personal goals private; team_goals admin-write / team-read
  await asUser(client, USERS.bob, async () => {
    await client.query(
      "insert into public.goals (user_id, team_id, kind, target_hours, starts_on, ends_on) values ($1, $2, 'weekly_hours', 14, '2026-12-07', '2026-12-13')",
      [USERS.bob, teamA.id]
    );
    await expectThrows(
      client,
      () =>
        client.query(
          "insert into public.team_goals (team_id, weekly_target_hours, updated_by) values ($1, 50, $2)",
          [teamA.id, USERS.bob]
        ),
      "member cannot set team_goals"
    );
  });
  await asUser(client, USERS.alice, async () => {
    const { rows } = await client.query("select id from public.goals");
    assert.equal(rows.length, 0, "admin cannot read member personal goals");
    await client.query(
      "insert into public.team_goals (team_id, weekly_target_hours, updated_by) values ($1, 50, $2)",
      [teamA.id, USERS.alice]
    );
  });
  await asUser(client, USERS.bob, async () => {
    const { rows } = await client.query("select weekly_target_hours from public.team_goals");
    assert.equal(Number(rows[0]?.weekly_target_hours), 50);

    // 5. After leaving team, Bob still sees his own study_sessions (R-TEAM-11), and live_status is deleted
    await client.query("select public.leave_team()");
    const { rows: ownSessions } = await client.query("select id, team_id from public.study_sessions");
    assert.equal(ownSessions.length, 1);
    assert.equal(ownSessions[0].team_id, teamA.id);
  });
  await asUser(client, USERS.alice, async () => {
    const { rows } = await client.query("select user_id from public.live_status where user_id = $1", [
      USERS.bob,
    ]);
    assert.equal(rows.length, 0, "leaving/removing member deletes their live_status row");
  });

  console.log("All M2 RLS & isolation checks passed (rolled back cleanly).");
} finally {
  await client.query("rollback").catch(() => {});
  await client.end();
}
