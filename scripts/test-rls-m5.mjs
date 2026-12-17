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
  const reqBob = await asUser(client, USERS.bob, async () => {
    const { rows } = await client.query("select * from public.request_to_join_team($1)", [
      teamA.join_code,
    ]);
    return rows[0];
  });
  await asUser(client, USERS.alice, async () => {
    await client.query("select public.review_join_request($1, true)", [reqBob.id]);
  });

  // Personal task & personal event created by Bob must NOT be visible to admin Alice
  await asUser(client, USERS.bob, async () => {
    await client.query(
      "insert into public.tasks (team_id, creator_id, scope, title) values ($1, $2, 'personal', 'Private Task')",
      [teamA.id, USERS.bob]
    );
    await client.query(
      "insert into public.tasks (team_id, creator_id, scope, title) values ($1, $2, 'team', 'Shared Task')",
      [teamA.id, USERS.bob]
    );
    await client.query(
      "insert into public.calendar_events (team_id, creator_id, visibility, title, starts_at) values ($1, $2, 'personal', 'Private Event', now())",
      [teamA.id, USERS.bob]
    );
    await client.query(
      "insert into public.calendar_events (team_id, creator_id, visibility, title, starts_at) values ($1, $2, 'team', 'Shared Event', now())",
      [teamA.id, USERS.bob]
    );
  });

  await asUser(client, USERS.alice, async () => {
    const { rows: tasks } = await client.query("select title from public.tasks");
    assert.deepEqual(
      tasks.map((t) => t.title),
      ["Shared Task"]
    );
    const { rows: events } = await client.query("select title from public.calendar_events");
    assert.deepEqual(
      events.map((e) => e.title),
      ["Shared Event"]
    );
  });

  // Team B (Carol) setup
  const teamB = await asUser(client, USERS.carol, async () => {
    const { rows } = await client.query(
      "select * from public.create_team('Team Beta', 'team-beta')"
    );
    return rows[0];
  });
  const carolTask = await asUser(client, USERS.carol, async () => {
    const { rows } = await client.query(
      "insert into public.tasks (team_id, creator_id, scope, title) values ($1, $2, 'team', 'Beta Task') returning id",
      [teamB.id, USERS.carol]
    );
    return rows[0];
  });

  // Fetch Bob's shared & private task IDs
  const { rows: bobTasks } = await asUser(client, USERS.bob, () =>
    client.query("select id, scope from public.tasks where creator_id = $1", [USERS.bob])
  );
  const bobShared = bobTasks.find((t) => t.scope === "team");
  const bobPrivate = bobTasks.find((t) => t.scope === "personal");

  // 1. Bob cannot assign Carol (another team) to Team A task, or assign anyone to personal task
  await asUser(client, USERS.bob, async () => {
    await expectThrows(
      client,
      () =>
        client.query("insert into public.task_assignees (task_id, user_id) values ($1, $2)", [
          bobShared.id,
          USERS.carol,
        ]),
      "cannot assign user from another team"
    );
    await expectThrows(
      client,
      () =>
        client.query("insert into public.task_assignees (task_id, user_id) values ($1, $2)", [
          bobPrivate.id,
          USERS.alice,
        ]),
      "cannot assign user to personal task"
    );
  });

  // 2. Bob cannot comment on Team B's task, and Alice cannot comment on Bob's personal task
  await asUser(client, USERS.bob, async () => {
    await expectThrows(
      client,
      () =>
        client.query(
          "insert into public.task_comments (task_id, team_id, user_id, body) values ($1, $2, $3, 'Cross team')",
          [carolTask.id, teamB.id, USERS.bob]
        ),
      "cannot comment on another team's task"
    );
    await expectThrows(
      client,
      () =>
        client.query(
          "insert into public.task_comments (task_id, team_id, user_id, body) values ($1, $2, $3, 'Spoof team')",
          [carolTask.id, teamA.id, USERS.bob]
        ),
      "cannot comment on another team's task with own team_id"
    );
  });
  await asUser(client, USERS.alice, async () => {
    await expectThrows(
      client,
      () =>
        client.query(
          "insert into public.task_comments (task_id, team_id, user_id, body) values ($1, $2, $3, 'Peek')",
          [bobPrivate.id, teamA.id, USERS.alice]
        ),
      "admin cannot comment on member's personal task"
    );
  });

  // 3. Subtask integrity: cannot attach across teams, across personal/team scope, or >1 level
  await asUser(client, USERS.bob, async () => {
    await expectThrows(
      client,
      () =>
        client.query(
          "insert into public.tasks (team_id, creator_id, scope, parent_id, title) values ($1, $2, 'team', $3, 'Cross team sub')",
          [teamA.id, USERS.bob, carolTask.id]
        ),
      "cannot attach subtask across teams"
    );
    await expectThrows(
      client,
      () =>
        client.query(
          "insert into public.tasks (team_id, creator_id, scope, parent_id, title) values ($1, $2, 'personal', $3, 'Cross scope sub')",
          [teamA.id, USERS.bob, bobShared.id]
        ),
      "cannot attach personal subtask to team parent"
    );
    const { rows: [sub] } = await client.query(
      "insert into public.tasks (team_id, creator_id, scope, parent_id, title) values ($1, $2, 'team', $3, 'Valid sub') returning id",
      [teamA.id, USERS.bob, bobShared.id]
    );
    // Regression: updating subtask must not trigger tasks <-> task_assignees RLS recursion
    const { rows: [updSub] } = await client.query(
      "update public.tasks set status = 'done', progress = 100 where id = $1 returning status",
      [sub.id]
    );
    assert.equal(updSub.status, "done");
    await expectThrows(
      client,
      () =>
        client.query(
          "insert into public.tasks (team_id, creator_id, scope, parent_id, title) values ($1, $2, 'team', $3, 'Grandchild sub')",
          [teamA.id, USERS.bob, sub.id]
        ),
      "cannot nest subtasks >1 level"
    );
  });

  console.log("All M5 RLS, depth & privacy checks passed (rolled back cleanly).");
} finally {
  await client.query("rollback").catch(() => {});
  await client.end();
}
