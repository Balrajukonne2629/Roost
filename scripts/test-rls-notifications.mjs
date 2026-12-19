import assert from "node:assert/strict";
import { connectDb } from "./db-common.mjs";
import { USERS, asUser, expectThrows, seedTestUsers } from "./rls-harness.mjs";

assert.notEqual(process.env.ALLOW_REMOTE, "1", "Local database required");
const client = await connectDb();
const { alice, bob, carol } = USERS;
const insert = `insert into public.notifications (user_id, team_id, type, title)
                values ($1, $2, 'test', 'Isolation check')`;
const queryAs = (id, sql, params) => asUser(client, id, () => client.query(sql, params));
let failures = 0;

async function check(label, run) {
  await client.query("savepoint notification_case");
  try {
    await run();
    console.log("PASS", label);
  } catch (error) {
    failures++;
    console.error("FAIL", label, "-", error.message);
  } finally {
    await client.query("rollback to notification_case");
    await client.query("release notification_case");
  }
}

// Catch inside asUser so RESET ROLE never hides the original SQLSTATE.
async function denied(label, sql, params) {
  await check("denied: " + label, () =>
    asUser(client, bob, () =>
      expectThrows(client, () => client.query(sql, params), label, { code: "42501" })
    )
  );
}

async function readable(label, id) {
  await check(label, async () => {
    const { rows } = await queryAs(bob, "select id from notifications where id = $1", [id]);
    assert.deepEqual(rows, [{ id }]);
    const updated = await queryAs(
      bob,
      "update notifications set read_at = now() where id = $1 returning id, read_at",
      [id]
    );
    assert.equal(updated.rows[0]?.id, id);
    assert.ok(updated.rows[0].read_at);
  });
}

async function hidden(label, id) {
  await check(label, async () => {
    for (const sql of [
      "select id from notifications where id = $1",
      "update notifications set read_at = now() where id = $1 returning id",
    ]) {
      const { rows } = await queryAs(bob, sql, [id]);
      assert.equal(rows.length, 0, sql);
    }
  });
}

try {
  await client.query("begin");
  await seedTestUsers(client);
  const teamA = (await queryAs(alice, "select * from create_team('Alpha','alpha')")).rows[0];
  const teamB = (await queryAs(carol, "select * from create_team('Bravo','bravo')")).rows[0];
  const request = await queryAs(bob, "select * from request_to_join_team($1)", [teamA.join_code]);
  await queryAs(alice, "select review_join_request($1,true)", [request.rows[0].id]);

  await client.query("set local role service_role");
  const deliver = async (user, team) =>
    (await client.query(insert + " returning id", [user, team])).rows[0].id;
  const own = await deliver(bob, teamA.id);
  const global = await deliver(bob, null);
  const other = await deliver(alice, teamA.id);
  const foreign = await deliver(bob, teamB.id);
  await client.query("reset role");
  console.log("PASS service_role inserts team and null-team notifications");

  await check("anon reads zero rows", async () => {
    await client.query("set local role anon");
    const { rows } = await client.query("select id from public.notifications");
    assert.equal(rows.length, 0);
  });

  await readable("own team read and mark read", own);
  await readable("own null-team read and mark read", global);
  await hidden("other recipient hidden", other);
  await hidden("foreign team hidden even for named recipient", foreign);
  await denied("foreign team insert", insert, [bob, teamB.id]);
  await denied("other recipient insert", insert, [alice, teamA.id]);
  await denied("null team insert", insert, [bob, null]);
  await denied("active team self-insert", insert, [bob, teamA.id]);
  await denied("retag own row to foreign team", "update notifications set team_id=$1 where id=$2", [
    teamB.id,
    own,
  ]);

  // Use otherwise eligible values to distinguish column grants from row filters.
  await denied("clear team_id", "update notifications set team_id=null where id=$1", [own]);
  await denied("change user_id", "update notifications set user_id=$1 where id=$2", [alice, own]);
  await denied("edit title", "update notifications set title='Changed' where id=$1", [own]);
  await denied("edit content", "update notifications set body='Changed' where id=$1", [own]);
  await denied("edit target", "update notifications set target_path='/team' where id=$1", [own]);
  await denied("delete own row", "delete from notifications where id=$1", [own]);

  await queryAs(bob, "select leave_team()");
  const membership = await queryAs(bob, "select is_team_member($1) as active", [teamA.id]);
  assert.equal(membership.rows[0].active, false);
  await denied("departed member insert", insert, [bob, teamA.id]);
  await hidden("old team hidden after departure", own);
  await readable("null-team access after departure", global);
  console.log("Notification failures:", failures);
  if (failures) process.exitCode = 1;
} finally {
  await client.query("rollback");
  await client.end();
}
