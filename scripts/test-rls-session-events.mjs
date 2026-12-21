import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { connectDb } from "./db-common.mjs";
import { USERS, asUser, expectThrows, seedTestUsers } from "./rls-harness.mjs";

const client = await connectDb();
const { alice: admin, bob: owner, carol: outsider, dave: teammate } = USERS;
const session = randomUUID();
const insert = `insert into public.session_events
  (session_id, user_id, team_id, event_type, subject, seq)
  values ($1, $2, $3, $4, 'Calculus', $5) returning event_type, seq`;
const query = (user, sql, params = []) => asUser(client, user, () => client.query(sql, params));

async function denied(user, label, values, code = "42501") {
  await asUser(client, user, async () => {
    const err = await expectThrows(client, () => client.query(insert, values), label, { code });
    if (code === "23514") assert.equal(err.constraint, "session_events_event_type_check");
    console.log("PASS", label, err.code, err.message);
  });
}

// Keep successful inserts so the owner's attempt encounters any stolen sequence.
// Recover SQL errors before asUser resets the role.
async function tryBreak(id, user, team) {
  return asUser(client, user, async () => {
    await client.query("savepoint try_break");
    try {
      const result = await client.query(insert, [id, user, team, "break", 1]);
      assert.deepEqual(result.rows, [{ event_type: "break", seq: 1 }]);
      return { code: null, detail: "INSERT 1" };
    } catch (err) {
      await client.query("rollback to try_break");
      if (!["42501", "23505"].includes(err.code)) throw err;
      return { code: err.code, detail: `${err.code} ${err.message}` };
    } finally {
      await client.query("release try_break");
    }
  });
}

try {
  await client.query("begin");
  await seedTestUsers(client);
  const [a] = (await query(admin, "select * from create_team('Alpha','events-alpha')")).rows;
  const [b] = (await query(outsider, "select * from create_team('Bravo','events-bravo')")).rows;
  for (const member of [owner, teammate]) {
    const [req] = (await query(member, "select * from request_to_join_team($1)", [a.join_code])).rows;
    await query(admin, "select review_join_request($1, true)", [req.id]);
  }

  async function append(id, type, seq) {
    const result = await query(owner, insert, [id, owner, a.id, type, seq]);
    assert.deepEqual(result.rows, [{ event_type: type, seq }]);
    console.log("PASS owner", type, seq);
  }

  await append(session, "start", 0);
  await denied(owner, "pause rejected by CHECK", [session, owner, a.id, "pause", 1], "23514");
  await denied(admin, "teammate cannot impersonate owner", [session, owner, a.id, "break", 1]);
  await denied(outsider, "outsider cannot insert into Alpha", [session, outsider, a.id, "break", 1]);
  await append(session, "break", 1);
  await append(session, "resume", 2);
  await append(session, "stop", 3);

  const read = "select id from public.session_events where session_id=$1";
  assert.equal((await query(owner, read, [session])).rowCount, 4);
  assert.equal((await query(outsider, read, [session])).rowCount, 0);
  console.log("PASS owner reads 4 rows, outsider reads 0 rows");

  for (const [label, user, team] of [
    ["same team", teammate, a.id],
    ["other team", outsider, b.id],
  ]) {
    const id = randomUUID();
    await append(id, "start", 0);
    const otherResult = await tryBreak(id, user, team);
    const ownerResult = await tryBreak(id, owner, a.id);
    const ok = otherResult.code === "42501" && ownerResult.code === null;
    console.log(ok ? "PASS" : "FAIL", label, "session_id ownership");
    console.log("  B break seq 1 expected 42501, got", otherResult.detail);
    console.log("  A break seq 1 expected INSERT 1, got", ownerResult.detail);
    if (!ok) process.exitCode = 1;
  }

  const recovered = randomUUID();
  const past = Date.now() - 3 * 86400_000;
  for (const [seq, type, offset] of [[0, "start", 0], [1, "break", 60_000], [2, "stop", 7260_000]]) {
    const timestamp = new Date(past + offset);
    const { rows } = await query(owner, `insert into public.session_events
      (session_id, user_id, team_id, event_type, subject, seq, occurred_at)
      values ($1, $2, $3, $4, 'Math', $5, $6) returning occurred_at, seq, event_type`,
    [recovered, owner, a.id, type, seq, timestamp]);
    assert.deepEqual(rows, [{ occurred_at: timestamp, seq, event_type: type }]);
  }
  console.log("PASS backdated stop seq 2 at break start + 2h, three-day recovery");

  const open = randomUUID();
  await append(open, "start", 0);
  await query(owner, "select leave_team()");
  const membership = await query(owner, "select is_team_member($1) as active", [a.id]);
  assert.equal(membership.rows[0].active, false);
  await denied(owner, "departed owner cannot append", [open, owner, a.id, "break", 1]);
} finally {
  await client.query("rollback");
  await client.end();
}
