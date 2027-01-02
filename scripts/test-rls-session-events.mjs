import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { connectDb } from "./db-common.mjs";
import { USERS, asUser, expectThrows, seedTestUsers } from "./rls-harness.mjs";

const client = await connectDb();
const { alice: admin, bob: owner, carol: outsider, dave: teammate } = USERS;
const session = randomUUID();
const query = (user, sql, params = []) => asUser(client, user, () => client.query(sql, params));
const start = "select * from public.start_session($1,'Calculus',null,$2)";
const takeBreak = "select public.take_break($1,0)";

async function denied(user, label, sql, values) {
  await asUser(client, user, () =>
    expectThrows(client, () => client.query(sql, values), label, { code: "42501" }));
  console.log("PASS", label);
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
    const rpc = { break: "take_break", resume: "resume_session", stop: "stop_session" };
    if (type === "start") await query(owner, start, [a.id, id]);
    else if (type === "stop") await query(owner, "select public.stop_session($1)", [id]);
    else await query(owner, `select public.${rpc[type]}($1,$2)`, [id, seq - 1]);
    const result = await query(owner, `select event_type, seq, user_id, team_id
      from public.session_events where session_id=$1 and seq=$2`, [id, seq]);
    assert.deepEqual(result.rows, [{ event_type: type, seq, user_id: owner, team_id: a.id }]);
    console.log("PASS owner", type, seq);
  }

  await append(session, "start", 0);
  // The API cannot emit pause. Check the database constraint outside RLS.
  const invalid = await expectThrows(client, () => client.query(`insert into public.session_events
    (session_id,user_id,team_id,event_type,subject,seq) values ($1,$2,$3,'pause','Math',1)`,
    [session, owner, a.id]), "pause rejected by CHECK", { code: "23514" });
  assert.equal(invalid.constraint, "session_events_event_type_check");
  await denied(admin, "teammate cannot impersonate owner", takeBreak, [session]);
  await denied(outsider, "outsider cannot start in Alpha", start, [a.id, randomUUID()]);
  await denied(outsider, "outsider cannot append in Alpha", takeBreak, [session]);
  await denied(owner, "owner cannot bypass the transition RPC", `insert into public.session_events
    (session_id,user_id,team_id,event_type,subject,seq) values ($1,$2,$3,'break','Math',1)`,
    [session, owner, a.id]);
  await append(session, "break", 1);
  await append(session, "resume", 2);
  await append(session, "stop", 3);

  const read = "select id from public.session_events where session_id=$1";
  assert.equal((await query(owner, read, [session])).rowCount, 4);
  for (const user of [admin, teammate, outsider]) {
    assert.equal((await query(user, read, [session])).rowCount, 0);
  }

  for (const [label, user, team] of [
    ["same team", teammate, a.id],
    ["other team", outsider, b.id],
  ]) {
    const id = randomUUID();
    await append(id, "start", 0);
    assert.equal((await query(user, "select is_team_member($1) as member", [team])).rows[0].member, true);
    await denied(user, label + " cannot claim break seq 1", takeBreak, [id]);
    await append(id, "break", 1);
    await append(id, "stop", 2);
  }

  const recovered = randomUUID();
  await append(recovered, "start", 0);
  await append(recovered, "break", 1);
  // Simulate three days without a read. Only the fixture can set server time.
  await client.query(`update active_sessions set started_at=now()-interval '3 days',
    state_since=now()-interval '3 days'+interval '1 minute' where session_id=$1`, [recovered]);
  await client.query(`update session_events set occurred_at=now()-interval '3 days'+seq*interval '1 minute'
    where session_id=$1`, [recovered]);
  await query(owner, "select get_active_session()");
  const stop = await query(owner, `select seq, event_type, occurred_at=now()-interval '3 days'
    +interval '121 minutes' as on_time from session_events where session_id=$1 and seq=2`, [recovered]);
  assert.deepEqual(stop.rows, [{ seq: 2, event_type: "stop", on_time: true }]);
  console.log("PASS backdated stop seq 2 at break start + 2h, three-day recovery");

  const open = randomUUID();
  await append(open, "start", 0);
  await query(owner, "select leave_team($1)", [a.id]);
  const membership = await query(owner, "select is_team_member($1) as active", [a.id]);
  assert.equal(membership.rows[0].active, false);
  await denied(owner, "departed owner cannot append", takeBreak, [open]);
  await denied(owner, "departed owner cannot restart", start, [a.id, randomUUID()]);
} finally {
  await client.query("rollback");
  await client.end();
}
