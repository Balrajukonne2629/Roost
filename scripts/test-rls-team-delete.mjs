// Filtered DELETE uses WHERE on the fixture key and RETURNING that key.
// Unfiltered DELETE uses neither clause, so SELECT policies cannot mask a DELETE gap.
import assert from "node:assert/strict";
import { connectLocalDb } from "./local-membership-db.mjs";
import { USERS, asUser, seedTestUsers } from "./rls-harness.mjs";

const client = await connectLocalDb();
const { alice: admin, bob: owner, carol: outsider, dave: peer } = USERS;
const query = (user, sql, args = []) => asUser(client, user, () => client.query(sql, args));
let failures = 0;
let checks = 0;

async function join(user, team, approver) {
  const { rows: [request] } = await query(user, "select * from request_to_join_team($1)", [
    team.join_code,
  ]);
  await query(approver, "select review_join_request($1,true)", [request.id]);
}

function report(label, actual, expected) {
  checks++;
  if (actual !== expected) failures++;
  console.log(actual === expected ? "PASS" : "FAIL", label, "expected", expected, "got", actual);
}

// Use a fresh savepoint per DELETE, including when a denial unexpectedly succeeds.
async function check(label, user, sql, args, expected) {
  await client.query("savepoint delete_case");
  try {
    const { rowCount } = await query(user, sql, args);
    report(label, rowCount, expected);
  } finally {
    await client.query("rollback to delete_case");
    await client.query("release delete_case");
  }
}

try {
  await client.query("begin");
  await seedTestUsers(client);
  const { rows: [alpha] } = await query(admin, "select * from create_team('Alpha','delete-alpha')");
  const { rows: [beta] } = await query(outsider, "select * from create_team('Beta','delete-beta')");
  await join(owner, alpha, admin);
  await join(peer, alpha, admin);

  // All identifiers are fixed test literals. Both task scopes share one DELETE policy.
  const fixtures = [
    ["announcements", "author_id,title,body", "$2,'Notice','Body'", true],
    // Author-only by design, moderation undecided.
    ["chat_messages", "user_id,body", "$2,'Hello'", false],
    ["live_status", null, null, false],
    ["projects", "created_by,name", "$2,'Study'", true],
    ["tasks", "creator_id,scope,title", "$2,'team','Shared'", true],
    ["tasks", "creator_id,scope,title", "$2,'personal','Private'", false],
    ["vault_items", "uploader_id,kind,title,url", "$2,'link','Docs','https://example.com'", true],
  ];
  const targets = [];
  for (const [table, columns, values, adminAllowed] of fixtures) {
    const key = table === "live_status" ? "user_id" : "id";
    const label = table === "tasks" ? (adminAllowed ? "tasks.team" : "tasks.personal") : table;
    const { rows: [row] } = table === "live_status"
      ? await query(owner, "select user_id from public.start_session($1,'Study')", [alpha.id])
      : await query(owner,
        `insert into public.${table} (team_id,${columns}) values ($1,${values}) returning ${key}`,
        [alpha.id, owner]);
    const sql = `delete from public.${table} where ${key}=$1 returning ${key}`;
    const args = [row[key]];
    targets.push({ table, label, sql, args, adminAllowed });
    await check(label + " active owner", owner, sql, args, 1);
    await check(label + " same-team admin", admin, sql, args, Number(adminAllowed));
    await check(label + " peer", peer, sql, args, 0);
    await check(label + " other-team admin", outsider, sql, args, 0);
  }

  // Promote a non-author, then verify loss of admin rights on departure.
  // Roll this back so the peer remains a regular member for the owner tests.
  await client.query("savepoint admin_departure");
  await query(admin, "select set_member_role($1,$2,'admin')", [alpha.id, peer]);
  for (const expected of [true, false]) {
    if (!expected) await query(peer, "select leave_team()");
    const { rows } = await query(peer, "select is_team_admin($1) as admin", [alpha.id]);
    assert.deepEqual(rows, [{ admin: expected }]);
    console.log("PASS is_team_admin", expected ? "before leave" : "after leave", rows[0].admin);
  }
  for (const { table, label, sql, args, adminAllowed } of targets) {
    if (!adminAllowed && table !== "chat_messages") continue;
    await check(label + " departed admin filtered", peer, sql, args, 0);
    await check(label + " departed admin unfiltered", peer, `delete from public.${table}`, [], 0);
  }
  await client.query("rollback to admin_departure");
  await client.query("release admin_departure");

  // Inspect both fixture IDs outside RLS so hidden rows cannot appear deleted.
  // Keep the authenticated DELETE free of WHERE and RETURNING.
  async function checkUnfilteredTasks(state) {
    const tasks = targets.filter(({ table }) => table === "tasks");
    const ids = tasks.map(({ args }) => args[0]);
    const read = "select id from public.tasks where id = any($1::uuid[])";
    assert.equal((await client.query(read, [ids])).rowCount, 2);
    await client.query("savepoint task_delete");
    try {
      const { rowCount } = await query(owner, "delete from public.tasks");
      const remaining = (await client.query(read, [ids])).rows.map(({ id }) => id);
      assert.equal(rowCount, ids.length - remaining.length);
      for (const { label, args } of tasks) {
        report(state + " " + label + " unfiltered", Number(!remaining.includes(args[0])),
          Number(label === "tasks.personal"));
      }
    } finally {
      await client.query("rollback to task_delete");
      await client.query("release task_delete");
    }
  }

  async function checkFormerOwner(state) {
    const { rows } = await query(owner, "select is_team_member($1) as active", [alpha.id]);
    assert.deepEqual(rows, [{ active: false }]);
    // 0015 removes live_status on membership deletion. Verify the actual
    // cleanup outside RLS, then isolate the policy with a synthetic stale row.
    const live = await client.query("select user_id from public.live_status where user_id=$1", [owner]);
    assert.equal(live.rowCount, 0);
    console.log("PASS", state, "live_status cleanup verified");
    await client.query("savepoint stale_status");
    await client.query(
      "insert into public.live_status (team_id,user_id,state) values ($1,$2,'idle')",
      [alpha.id, owner]
    );
    for (const { label, sql, args } of targets) {
      const name = label === "live_status" ? "synthetic stale live_status" : label;
      const personal = label === "tasks.personal";
      await check(state + " " + name + " filtered", owner, sql, args, Number(personal));
      if (personal) {
        await check(state + " personal peer", peer, sql, args, 0);
        await check(state + " personal same-team admin", admin, sql, args, 0);
        await check(state + " personal other-team admin", outsider, sql, args, 0);
      }
    }
    // WHERE and RETURNING can add SELECT restrictions that mask a weak DELETE policy.
    for (const table of new Set(fixtures.map(([name]) => name))) {
      if (table === "tasks") {
        await checkUnfilteredTasks(state);
        continue;
      }
      const name = table === "live_status" ? "synthetic stale live_status" : table;
      await check(state + " " + name + " unfiltered", owner, `delete from public.${table}`, [], 0);
    }
    await client.query("rollback to stale_status");
    await client.query("release stale_status");
  }

  await client.query("savepoint before_leave");
  await query(owner, "select leave_team()");
  await checkFormerOwner("departed");
  await join(owner, beta, outsider);
  await checkFormerOwner("moved");
  await client.query("rollback to before_leave");
  await query(admin, "select remove_team_member($1,$2)", [alpha.id, owner]);
  await checkFormerOwner("removed");
} finally {
  await client.query("rollback");
  await client.end();
}

console.log("DELETE checks:", checks, "passed:", checks - failures, "failed:", failures);
if (failures) process.exitCode = 1;
