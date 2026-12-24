// Only run with an isolated PostgreSQL cluster and real local PostgREST.
// Each case gets a new member and session. Drop the cluster after the suite.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function testStops(db, client) {
  const query = async (sql, args = []) => (await db.query(sql, args)).rows;
  const [target] = await query("select host(inet_server_addr()) ip, current_setting('data_directory') dir");
  assert.equal(target.ip, "127.0.0.1");
  assert.match(target.dir.replaceAll("\\", "/"), /\/\.tanstack\/widget-pgrst16\/db-[\w-]+$/);
  async function account() {
    const id = randomUUID();
    await query(`insert into auth.users(id,instance_id,aud,role,email,raw_user_meta_data,created_at,updated_at)
      values($1,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',$2,'{}',now(),now())`,
      [id, id + "@roost-test.local"]);
    return id;
  }
  const admin = await account();
  const teams = [randomUUID(), randomUUID()];
  for (const team of teams) {
    await query("insert into teams(id,name,slug,join_code,created_by) values ($1,'Test',$2,generate_join_code(),$3)",
      [team, "stop-" + team.slice(0, 12), admin]);
    await query("insert into team_members(team_id,user_id,role) values($1,$2,'admin')", [team, admin]);
  }
  const rpc = async (api, name, args) => {
    const { data, error } = await api.rpc(name, args);
    if (error) throw Error(name + " " + error.code + " " + error.message);
    return data;
  };
  let number = 0;
  async function fixture(label, state = "studying", age = 600, since = 300) {
    console.log("CASE", label);
    const user = await account(), team = teams[number++ % 2], id = randomUUID();
    await query("insert into team_members(team_id,user_id,role) values($1,$2,'member')", [team, user]);
    const api = client(user), base = { p_session_id: id };
    const start = await rpc(api, "start_session", { ...base, p_team_id: team, p_subject: "Math" });
    assert.equal(start.session_id, id);
    let seq = start.seq;
    const step = async name => {
      const result = await rpc(api, name, { ...base, p_expected_seq: seq });
      assert.equal(result.seq, ++seq);
    };
    if (state !== "studying") await step("take_break");
    if (state === "resumed") await step("resume_session");
    const [{ now }] = await query("select date_trunc('second', clock_timestamp()) as now");
    const stamp = seconds => new Date(+now - seconds * 1000).toISOString();
    const times = [stamp(age), stamp(state === "resumed" ? since + 60 : since), stamp(since)];
    await query(`update active_sessions set started_at=$2, state_since=$3,
      breaks=$4::interval where session_id=$1`, [id, times[0], times[seq], seq === 2 ? "1 minute" : "0"]);
    await query("update session_events set occurred_at=($2::timestamptz[])[seq+1] where session_id=$1", [id, times]);
    const command = { ...base, p_expected_seq: seq, p_offline_at: stamp(60) };
    const snapshot = async () => ({
      active: await query("select * from active_sessions where session_id=$1", [id]),
      events: await query("select seq,event_type,occurred_at::text from session_events where session_id=$1 order by seq", [id]),
      saved: await query("select *,ended_at::text exact_end from study_sessions where id=$1", [id]),
    });
    async function saved(at) {
      const result = await snapshot();
      assert.equal(result.active.length, 0);
      const stops = result.events.filter(e => e.event_type === "stop");
      assert.equal(stops.length, 1);
      assert.equal(result.saved.length, 1);
      const row = result.saved[0];
      assert.equal(row.user_id, user);
      assert.equal(row.team_id, team);
      assert.equal(stops[0].occurred_at, row.exact_end);
      if (at) assert.equal(row.ended_at.toISOString(), at);
      return row;
    }
    async function accept(args = command) {
      assert.equal(await rpc(api, "stop_session", args), id);
      const row = await saved(args.p_offline_at);
      const before = await snapshot();
      assert.equal(await rpc(api, "stop_session", args), id);
      assert.deepEqual(await snapshot(), before);
      console.log("PASS confirmed twice, one summary", row.focus_seconds, "focus", row.break_seconds, "break");
      return row;
    }
    async function reject(args = command, actor = api, code = "22023") {
      const before = await snapshot();
      const { error } = await actor.rpc("stop_session", args);
      assert.equal(error?.code, code, error?.message ?? "Unexpected success");
      assert.deepEqual(await snapshot(), before);
      console.log("PASS", error.code, error.message, "unchanged summaries:", before.saved.length);
    }
    async function depart(kind) {
      if (kind === "leave") await rpc(api, "leave_team", { p_team_id: team });
      else await rpc(client(admin), "remove_team_member", { p_team_id: team, p_user_id: user });
      assert.equal((await query("select from team_members where user_id=$1", [user])).length, 0);
      return saved();
    }
    return { api, base, command, step, depart, accept, reject, saved, stamp };
  }
  for (const kind of ["leave", "removal"]) {
    for (const state of ["studying", "break", "resumed"]) {
      const f = await fixture(kind + " earlier " + state, state);
      const old = await f.depart(kind);
      const updated = await f.accept();
      assert(updated.ended_at < old.ended_at);
      assert.equal(updated.focus_seconds, state === "break" ? 300 : state === "resumed" ? 480 : 540);
      assert.equal(updated.break_seconds, state === "break" ? 240 : state === "resumed" ? 60 : 0);
      console.log("PASS shortened",old.ended_at.toISOString(),updated.ended_at.toISOString());
      await f.reject({ ...f.command, p_offline_at: f.stamp(30) });
    }
  }
  for (const state of ["studying", "break"]) {
    const f = await fixture("past deadline " + state, state, state === "break" ? 10800 : 25200, 9000);
    await f.reject();
    assert.equal((await rpc(f.api, "get_active_session", {}))?.session_id ?? null, null);
    const row = await f.saved(f.stamp(state === "break" ? 1800 : 3600));
    assert.equal(row.focus_seconds, state === "break" ? 1800 : 21600);
    assert.equal(row.break_seconds, state === "break" ? 7200 : 0);
    console.log("PASS after expiry read",row.focus_seconds,"focus",row.break_seconds,"break");
    await f.reject();
  }
  for (const state of ["studying", "break", "resumed"]) {
    const f = await fixture("unchanged " + state, state);
    await f.accept();
    await f.reject({ ...f.command, p_offline_at: f.stamp(90) });
    await f.reject({ ...f.command, p_expected_seq: 99 });
  }
  for (const kind of ["active", "leave", "removal"]) {
    for (const state of ["break", "resumed"]) {
      const f = await fixture("changed " + state + " " + kind, state);
      if (kind !== "active") await f.depart(kind);
      // Both a pre-transition timestamp and one valid for the new state but stale by sequence.
      await f.reject({ ...f.command, p_expected_seq: 0, p_offline_at: f.stamp(420) });
      await f.reject({ ...f.command, p_expected_seq: 0 });
    }
  }
  const foreign = await fixture("other account and future stop");
  await foreign.reject(foreign.command, client(admin), "42501");
  await foreign.reject({ ...foreign.command, p_offline_at: foreign.stamp(-600) });
  for (const kind of ["id", "sequence", "timestamp", "both"]) {
    const f = await fixture("signature " + kind);
    const args = { ...f.base };
    if (["sequence", "both"].includes(kind)) args.p_expected_seq = 0;
    if (["timestamp", "both"].includes(kind)) args.p_offline_at = f.command.p_offline_at;
    await f.accept(args);
    if (kind === "id") await f.reject();
  }
  console.log("PASS all", number, "cases");
}
