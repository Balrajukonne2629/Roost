import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { connectLocalDb } from "./local-membership-db.mjs";
import { USERS, asUser, seedTestUsers } from "./rls-harness.mjs";

const client = await connectLocalDb();
const { alice: admin, bob: owner, carol: outsider } = USERS;
const id = randomUUID();
const goalId = randomUUID();
const insertGoal = `insert into public.goals
  (id, user_id, team_id, kind, target_hours, starts_on, ends_on)
  values ($1, $2, $3, 'weekly_hours', 5, current_date, current_date + 6)`;
const query = (user, sql, args = []) => asUser(client, user, () => client.query(sql, args));

async function join(team, approver) {
  const { rows: [request] } = await query(owner, "select * from request_to_join_team($1)", [
    team.join_code,
  ]);
  await query(approver, "select review_join_request($1, true)", [request.id]);
}

async function checkDelete(label, user, expected, returning = true) {
  await client.query("savepoint delete_case");
  try {
    const sql = "delete from public.study_sessions where id = $1" + (returning ? " returning id" : "");
    const { rowCount } = await query(user, sql, [id]);
    console.log(rowCount === expected ? "PASS" : "FAIL", label, "expected", expected, "got", rowCount);
    if (rowCount !== expected) process.exitCode = 1;
  } finally {
    await client.query("rollback to delete_case");
    await client.query("release delete_case");
  }
}

async function checkHistory(label) {
  const { rows } = await query(owner,
    "select public.is_team_member(team_id) as active from public.study_sessions where id = $1",
    [id]
  );
  assert.deepEqual(rows, [{ active: false }], label + " must retain read access without membership");
  await checkDelete(label + " DELETE RETURNING", owner, 0);
  await checkDelete(label + " DELETE without RETURNING", owner, 0, false);
}

// Keep the fixture unchanged even if a forbidden write succeeds. Recover
// before asUser resets the role so the original SQLSTATE is preserved.
async function goalCase(label, user, sql, args, expected) {
  const actual = await asUser(client, user, async () => {
    await client.query("savepoint goal_case");
    try {
      return (await client.query(sql, args)).rowCount;
    } catch (error) {
      if (error.code !== "42501") throw error;
      return error.code;
    } finally {
      await client.query("rollback to goal_case");
      await client.query("release goal_case");
    }
  });
  const passed = expected.includes(actual);
  console.log(passed ? "PASS" : "FAIL", label, "expected", expected.join("/"), "got", actual);
  if (!passed) process.exitCode = 1;
}

async function checkGoals(label, teamId, active) {
  const prefix = "goals " + label;
  await goalCase(prefix + " SELECT", owner, "select id from public.goals where id=$1", [goalId], [1]);
  await goalCase(prefix + " INSERT", owner, insertGoal, [randomUUID(), owner, teamId],
    active ? [1] : ["42501"]);
  await goalCase(prefix + " UPDATE", owner,
    "update public.goals set target_hours=7 where id=$1 returning id", [goalId],
    active ? [1] : [0, "42501"]);
  await goalCase(prefix + " DELETE", owner,
    "delete from public.goals where id=$1 returning id", [goalId], active ? [1] : [0]);
}

try {
  await client.query("begin");
  await seedTestUsers(client);
  const { rows: [alpha] } = await query(admin, "select * from create_team('Alpha','delete-alpha')");
  const { rows: [beta] } = await query(outsider, "select * from create_team('Beta','delete-beta')");
  await join(alpha, admin);
  await query(owner, insertGoal, [goalId, owner, alpha.id]);
  // Exercise the trigger independently of the membership policies.
  await client.query("savepoint goal_trigger");
  try {
    await assert.rejects(
      client.query("update public.goals set team_id=$2 where id=$1", [goalId, beta.id]),
      { code: "42501", message: "team_id is immutable" }
    );
    console.log("PASS goals team_id immutable with RLS bypassed");
  } finally {
    await client.query("rollback to goal_trigger");
    await client.query("release goal_trigger");
  }
  await checkGoals("active", alpha.id, true);
  for (const user of [admin, outsider]) {
    const label = user === admin ? "goals same-team admin" : "goals other-team admin";
    await goalCase(label + " SELECT", user, "select id from public.goals where id=$1", [goalId], [0]);
    await goalCase(label + " DELETE", user, "delete from public.goals where id=$1", [goalId], [0]);
  }
  await query(owner, `insert into public.study_sessions
    (id, user_id, team_id, subject, started_at, ended_at, focus_seconds)
    values ($1, $2, $3, 'Study', now() - interval '1 hour', now(), 3600)`, [id, owner, alpha.id]);

  await checkDelete("active owner", owner, 1);
  await checkDelete("same-team admin", admin, 0);
  await checkDelete("other-team admin", outsider, 0);

  await client.query("savepoint before_leave");
  await query(owner, "select public.leave_team()");
  await checkHistory("departed owner");
  await checkGoals("departed", alpha.id, false);
  await join(beta, outsider);
  await checkHistory("owner now in another team");
  await checkGoals("moved (old team)", alpha.id, false);
  await goalCase("goals moved INSERT new team", owner, insertGoal, [randomUUID(), owner, beta.id], [1]);
  await goalCase("goals moved UPDATE old team to new team", owner,
    "update public.goals set team_id=$2 where id=$1 returning id", [goalId, beta.id], [0, "42501"]);
  await client.query("rollback to before_leave");

  await query(admin, "select public.remove_team_member($1, $2)", [alpha.id, owner]);
  await checkHistory("removed owner");
  await checkGoals("removed", alpha.id, false);
} finally {
  await client.query("rollback");
  await client.end();
}
