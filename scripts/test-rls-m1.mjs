import assert from "node:assert/strict";
import { connectDb } from "./db-common.mjs";

import { USERS, asUser, expectThrows, seedTestUsers } from "./rls-harness.mjs";

const client = await connectDb();
try {
  await client.query("begin");

  // Seed 4 auth users inside rolled-back transaction
  await seedTestUsers(client);

  // Alice creates Team A, Carol creates Team B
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
  assert.equal(teamA.slug, "team-alpha");
  assert.equal(teamB.slug, "team-beta");

  // Bob requests to join Team A by join_code, Alice approves
  const reqBob = await asUser(client, USERS.bob, async () => {
    const { rows } = await client.query("select * from public.request_to_join_team($1)", [
      teamA.join_code,
    ]);
    return rows[0];
  });
  await asUser(client, USERS.alice, async () => {
    await client.query("select public.review_join_request($1, true)", [reqBob.id]);
  });

  // 0. get_pending_join_requests RPC: non-admin & other-team admin rejected; Team A admin gets 5 fields only
  const reqDave = await asUser(client, USERS.dave, async () => {
    const { rows } = await client.query("select * from public.request_to_join_team($1)", [
      teamA.join_code,
    ]);
    return rows[0];
  });
  await asUser(client, USERS.bob, async () => {
    await expectThrows(
      client,
      () => client.query("select * from public.get_pending_join_requests($1)", [teamA.id]),
      "non-admin member cannot call get_pending_join_requests"
    );
  });
  await asUser(client, USERS.carol, async () => {
    await expectThrows(
      client,
      () => client.query("select * from public.get_pending_join_requests($1)", [teamA.id]),
      "other-team admin cannot call get_pending_join_requests"
    );
  });
  await asUser(client, USERS.alice, async () => {
    const { rows } = await client.query("select * from public.get_pending_join_requests($1)", [
      teamA.id,
    ]);
    assert.equal(rows.length, 1);
    assert.deepEqual(Object.keys(rows[0]).sort(), [
      "avatar_path",
      "created_at",
      "display_name",
      "id",
      "user_id",
    ]);
    assert.equal(rows[0].user_id, USERS.dave);
    assert.equal(rows[0].display_name, "dave");
    await client.query("select public.review_join_request($1, false)", [reqDave.id]);
  });

  // 1. Isolation: Team A member (Bob) cannot see Team B
  await asUser(client, USERS.bob, async () => {
    const { rows: teams } = await client.query("select id from public.teams");
    assert.deepEqual(
      teams.map((t) => t.id),
      [teamA.id]
    );
    const { rows: profiles } = await client.query("select id from public.profiles order by id");
    assert.deepEqual(
      profiles.map((p) => p.id),
      [USERS.alice, USERS.bob]
    );
  });

  // 2. Isolation: Teamless user (Dave) sees 0 teams and only his own profile
  await asUser(client, USERS.dave, async () => {
    const { rows: teams } = await client.query("select id from public.teams");
    assert.equal(teams.length, 0);
    const { rows: profiles } = await client.query("select id from public.profiles");
    assert.deepEqual(
      profiles.map((p) => p.id),
      [USERS.dave]
    );
  });

  // 3. Member (Bob) cannot perform admin actions
  await asUser(client, USERS.bob, async () => {
    await expectThrows(
      client,
      () => client.query("select public.reset_join_code($1)", [teamA.id]),
      "member reset_join_code"
    );
    await expectThrows(
      client,
      () =>
        client.query("select public.set_member_role($1, $2, 'member')", [teamA.id, USERS.alice]),
      "member demote admin"
    );
    await expectThrows(
      client,
      () =>
        client.query("insert into public.invites (team_id, email, invited_by) values ($1, 'x@y.z', $2)", [
          teamA.id,
          USERS.bob,
        ]),
      "member insert invite"
    );
  });

  // 4. Second membership and last-admin guard
  let creationError;
  await asUser(client, USERS.bob, async () => {
    await client.query("savepoint second_team");
    try {
      const { rows: [second] } = await client.query(
        "select * from public.create_team('Second', 'second-team')"
      );
      const { rows } = await client.query(
        "select team_id, role from public.team_members where user_id=$1 order by role", [USERS.bob]
      );
      assert.deepEqual(rows, [
        { team_id: second.id, role: "admin" },
        { team_id: teamA.id, role: "member" },
      ]);
    } catch (error) {
      creationError = error;
    } finally {
      await client.query("rollback to second_team");
      await client.query("release second_team");
    }
  });

  await asUser(client, USERS.alice, async () => {
    await expectThrows(client, () => client.query("select public.leave_team()"), "last admin leave");
    await expectThrows(
      client,
      () =>
        client.query("select public.set_member_role($1, $2, 'member')", [teamA.id, USERS.alice]),
      "last admin demote self"
    );
  });

  // 5. Invite flow: Alice invites Dave, Dave accepts
  const inv = await asUser(client, USERS.alice, async () => {
    const { rows } = await client.query(
      "insert into public.invites (team_id, email, invited_by) values ($1, 'dave@roost-test.local', $2) returning *",
      [teamA.id, USERS.alice]
    );
    return rows[0];
  });
  await asUser(client, USERS.dave, async () => {
    await client.query("select public.accept_invite($1)", [inv.id]);
    const { rows: teams } = await client.query("select id from public.teams");
    assert.deepEqual(
      teams.map((t) => t.id),
      [teamA.id]
    );
  });

  // 6. Soft delete hides team immediately
  await asUser(client, USERS.alice, async () => {
    await expectThrows(
      client,
      () => client.query("select public.soft_delete_team($1, 'wrong-name')", [teamA.id]),
      "soft delete wrong confirmation"
    );
    await client.query("select public.soft_delete_team($1, 'Team Alpha')", [teamA.id]);
    const { rows: teams } = await client.query("select id from public.teams");
    assert.equal(teams.length, 0);
  });

  if (creationError) {
    console.log("[Phase 3] FAIL create second team while in team -", creationError.message);
    process.exitCode = 1;
  } else {
    console.log("[Phase 3] PASS All M1 RLS & team isolation checks passed (rolled back cleanly).");
  }
} catch (error) {
  console.log("[Phase 3] FAIL M1 RLS and team isolation -", error.message);
  process.exitCode = 1;
} finally {
  await client.query("rollback").catch(() => {});
  await client.end();
}
