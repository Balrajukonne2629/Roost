import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { connectDb } from "./db-common.mjs";
import { asUser, expectThrows } from "./rls-harness.mjs";

const db = await connectDb();
const [admin, owner, outsider, a, b] = Array.from({ length: 5 }, () => randomUUID());
const users = [admin, owner, outsider];
const workers = [];
let committed = false;
const startSql = "select * from public.start_session($1,'Math',$2,$3)";
const stopSql = "select public.stop_session($1) as id";
const offline = "select public.stop_session($1,now()+$2::interval) as id";
const reject = (sql, args, code = "22023") => asUser(db, owner, () =>
  expectThrows(db, () => db.query(sql, args), sql, { code }));

// Shift both the server snapshot and event history relative to transaction time.
async function backdate(id, age, openBreak = null) {
  await db.query(`update active_sessions set started_at=now()-$2::interval,
    state_since=now()-coalesce($3::interval,$2::interval) where session_id=$1`, [id, age, openBreak]);
  await db.query(`update session_events set occurred_at=now()-
    (case when seq=0 then $2::interval else $3::interval end) where session_id=$1`, [id, age, openBreak]);
}
const removeSql = "select public.remove_team_member($1,$2)";
const read = "select public.get_active_session() is null as idle";
const beat = "select (public.heartbeat_session($1)).session_id as id";
const manual = `insert into public.study_sessions
  (id,user_id,team_id,subject,started_at,ended_at,focus_seconds)
  values ($1,$2,$3,'Manual',now()-interval '1 minute',now(),60)`;

function stopOnLockError(error) {
  if (["40P01", "40001", "55P03", "57014"].includes(error?.code)) throw error;
}

async function one(sql, args = [], user = owner) {
  const { rows } = await asUser(db, user, () => db.query(sql, args));
  assert.equal(rows.length, 1);
  return rows[0];
}
const start = (team = a, id = randomUUID()) => one(startSql, [team, null, id]);
const deny = (sql, args, user = owner) => asUser(db, user, () =>
  expectThrows(db, () => db.query(sql, args), sql, { code: "42501" }));

async function saved(id, team = a) {
  const args = [id];
  const { rows } = await db.query("select * from study_sessions where id=$1", args);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].user_id, owner);
  assert.equal(rows[0].team_id, team);
  assert.equal((await db.query("select from active_sessions where session_id=$1", args)).rowCount, 0);
  const stops = await db.query(
    "select user_id,team_id from session_events where session_id=$1 and event_type='stop'", args);
  assert.deepEqual(stops.rows, [{ user_id: owner, team_id: team }]);
  return rows[0];
}

// Optional exact labels for isolated mutation checks. The RLS runner passes none.
const only = new Set(process.argv.slice(2));
const selected = label => !only.size || only.has(label);
async function check(label, run, race = false) {
  if (!selected(label)) return;
  if (!race) await db.query("begin");
  try {
    await run();
    console.log("[Phase 3] PASS", label);
  } catch (error) {
    console.error("[Phase 3] FAIL", label, error);
    stopOnLockError(error);
    process.exitCode = 1;
  } finally {
    if (!race) await db.query("rollback");
  }
}

// Hold the user's advisory lock until both independent requests are blocked.
// Confirm overlap before releasing the first request.
async function race(first, second) {
  const pending = [];
  await db.query("begin");
  try {
    await db.query("select pg_advisory_xact_lock(hashtextextended($1::text,41))", [owner]);
    for (const [i, [sql, args, user = owner]] of [first, second].entries()) {
      const worker = workers[i];
      await worker.query("begin");
      await worker.query("set local statement_timeout='15s'");
      await worker.query("set local role authenticated");
      await worker.query("select set_config('request.jwt.claims',$1,true)",
        [JSON.stringify({ role: "authenticated", sub: user })]);
      pending.push(worker.query(sql, args).then(async ({ rows }) => {
        await worker.query("commit");
        return { row: rows[0] };
      }).catch(async error => {
        await worker.query("rollback");
        return { error };
      }));
      const deadline = Date.now() + 5000;
      for (;;) {
        const { rows: [row] } = await db.query(
          "select cardinality(pg_blocking_pids($1)) > 0 as waiting", [worker.processID]);
        if (row.waiting) break;
        assert.ok(Date.now() < deadline, "request did not reach lock barrier");
        await new Promise(resolve => setTimeout(resolve, 15));
      }
    }
  } finally {
    await db.query("rollback");
    await Promise.allSettled(pending);
  }
  const results = await Promise.all(pending);
  for (const result of results) stopOnLockError(result.error);
  return results;
}

try {
  // Only randomized, committed fixtures can be shared across connections.
  await db.query("begin");
  for (const id of users) {
    await db.query(`insert into auth.users(id,instance_id,aud,role,email,raw_user_meta_data,created_at,updated_at)
      values ($1,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',$2,'{}',now(),now())`,
      [id, id + "@roost-test.local"]);
  }
  for (const team of [a, b]) {
    await db.query(`insert into teams(id,name,slug,join_code,created_by)
      values ($1,'Timer',$2,generate_join_code(),$3)`, [team, "timer-" + team.slice(0, 16), admin]);
    await db.query(`insert into team_members(team_id,user_id,role)
      values ($1,$2,'admin'),($1,$3,'member')`, [team, admin, owner]);
  }
  await db.query("commit");
  committed = true;

  await check("authenticated timer and history queries enforce RLS", async () => {
    for (const table of ["active_sessions", "session_events", "study_sessions"]) {
      assert.equal((await one("select row_security_active($1::regclass) as enabled", [table])).enabled, true);
    }
  });
  await check("legacy leave_team() saves the sole team's timer and preserves another member's timer", async () => {
    await one("select leave_team($1)", [b]);
    const other = await one(startSql, [b, null, randomUUID()], admin);
    const { session_id: id } = await start(a);
    await one("select leave_team()");
    assert.equal((await one("select count(*)::int n from team_members where user_id=$1", [owner])).n, 0);
    await saved(id, a);
    assert.equal((await one("select id from study_sessions where id=$1", [id])).id, id);
    assert.deepEqual(await one("select * from get_active_session()", [], admin), other);
  });
  await check("legacy leave_team() rejects multiple teams without changing membership or timer", async () => {
    const row = await start(b);
    await asUser(db, owner, () => expectThrows(db, () => db.query("select leave_team()"),
      "ambiguous legacy departure", { code: "P0001", message: /^Specify team$/ }));
    for (const team of [a, b]) {
      assert.equal((await one("select is_team_member($1) as member", [team])).member, true);
    }
    assert.deepEqual(await one("select * from get_active_session()"), row);
    assert.equal((await one("select count(*)::int n from study_sessions where id=$1", [row.session_id])).n, 0);
  });
  const directEvent = `insert into public.session_events
    (session_id,user_id,team_id,event_type,subject,seq) values ($1,$2,$3,$4,'Math',$5)`;
  for (const [label, actor] of [["another user", admin], ["self", owner]]) {
    await check("direct break resume and stop denied for " + label, async () => {
      const { session_id: id } = await start();
      await deny(directEvent, [id, owner, a, "break", 1], actor);
      await one("select take_break($1,0)", [id]);
      await deny(directEvent, [id, owner, a, "resume", 2], actor);
      await one("select resume_session($1,1)", [id]);
      await deny(directEvent, [id, owner, a, "stop", 3], actor);
    });
    await check("direct start denied for " + label, async () => {
      await deny(directEvent, [randomUUID(), owner, a, "start", 0], actor);
    });
  }
  await check("nonmember cannot start", () => deny(startSql, [a, null, randomUUID()], outsider));
  await check("team B cannot replace A even with the same ID", async () => {
    const row = await start();
    for (const id of [row.session_id, randomUUID()]) {
      await reject(startSql, [b, null, id], "P0001");
    }
    assert.deepEqual(await one("select * from get_active_session()"), row);
  });
  await check("break and resume retries cannot replay and focus excludes break", async () => {
    const { session_id: id } = await start();
    const pause = "select * from take_break($1,0)";
    const resume = "select * from resume_session($1,1)";
    await one(pause, [id]);
    await reject(pause, [id]);
    await backdate(id, "30 minutes", "10 minutes");
    await one(resume, [id]);
    await reject(resume, [id]);
    await reject(pause, [id]);
    await one("select take_break($1,2)", [id]);
    await reject(resume, [id]);
    await one(stopSql, [id]);
    const row = await saved(id);
    assert.equal(row.break_count, 2);
    assert.ok(row.break_seconds >= 600);
    const { rows } = await db.query(`select event_type,seq,occurred_at from session_events
      where session_id=$1 order by seq`, [id]);
    assert.deepEqual(rows.map(r => r.event_type), ["start","break","resume","break","stop"]);
    const { focus } = await one(`select floor(extract(epoch from
      (e[2]-e[1]+(e[4]-e[3]))))::int focus from
      (select array_agg(occurred_at order by seq) e from session_events where session_id=$1) x`, [id]);
    assert.equal(row.focus_seconds, focus);
  });
  await check("offline stop validates last event, future, cap and delayed sync", async () => {
    const { session_id: id } = await start();
    await backdate(id, "7 hours");
    for (const offset of ["-8 hours", "1 hour", "-59 minutes"]) await reject(offline, [id, offset]);
    for (let i = 0; i < 2; i++) assert.equal((await one(offline, [id, "-2 hours"])).id, id);
    assert.equal((await saved(id)).focus_seconds, 18000);
    const next = (await start()).session_id;
    await one("select take_break($1,0)", [next]);
    await backdate(next, "30 minutes", "10 minutes");
    await reject(offline, [next, "-11 minutes"]);
    await reject(offline, [next, "1 minute"]);
    await one(offline, [next, "-5 minutes"]);
    const row = await saved(next);
    assert.equal(row.focus_seconds, 1200);
    assert.equal(row.break_seconds, 300);
  });
  await check("other team and admin cannot read timer or read or edit summary", async () => {
    await db.query("insert into team_members(team_id,user_id,role) values($1,$2,'member')", [b, outsider]);
    const { session_id: id } = await start();
    for (const user of [outsider, admin]) {
      await deny(offline, [id, "0 seconds"], user);
      await deny("update active_sessions set seq=7 where session_id=$1", [id], user);
      for (const table of ["active_sessions","session_events"]) {
        assert.equal((await asUser(db, user, () => db.query(
          `select * from ${table} where session_id=$1`, [id]))).rowCount, 0);
      }
    }
    await one(stopSql, [id]);
    for (const user of [outsider, admin]) {
      await deny(stopSql, [id], user);
      for (const sql of ["select * from study_sessions", "update study_sessions set subject='Other'",
        "delete from study_sessions"]) {
        assert.equal((await asUser(db, user, () => db.query(sql + " where id=$1", [id]))).rowCount, 0);
      }
    }
    assert.equal((await saved(id)).subject, "Math");
  });
  await check("foreign-team activity denied even with both memberships", async () => {
    const { id } = await one(`insert into activities(team_id,user_id,name,normalized_key)
      values ($1,$2,'Math','math') returning id`, [b, owner]);
    await deny(startSql, [a, id, randomUUID()]);
  });
  await check("other user cannot read, break, resume or stop", async () => {
    const { session_id: id } = await start();
    assert.equal((await one(read, [], admin)).idle, true);
    assert.equal((await asUser(db, admin, () => db.query("select * from active_sessions"))).rowCount, 0);
    await deny("select take_break($1,0)", [id], admin);
    await one("select take_break($1,0)", [id]);
    await deny("select resume_session($1,1)", [id], admin);
    await deny(stopSql, [id], admin);
    assert.equal((await one("select state from get_active_session()")).state, "break");
  });
  await check("attacker with a running timer cannot change either session using victim ID", async () => {
    const victim = await start();
    const attacker = await one(startSql, [b, null, randomUUID()], admin);
    const ids = [victim.session_id, attacker.session_id];
    const snapshot = async () => (await db.query(
      "select to_jsonb(s) as data from active_sessions s where session_id=any($1) order by session_id",
      [ids])).rows;
    for (const rpc of ["take_break", "resume_session", "stop_session"]) {
      if (rpc === "resume_session") {
        await one("select take_break($1,0)", [victim.session_id]);
        await one("select take_break($1,0)", [attacker.session_id], admin);
      }
      const before = await snapshot();
      assert.equal(before.length, 2);
      await deny(`select public.${rpc}($1${rpc === "stop_session" ? "" : ",0"})`, [victim.session_id], admin);
      assert.deepEqual(await snapshot(), before);
    }
    assert.equal((await db.query("select from session_events where session_id=any($1)", [ids])).rowCount, 4);
    assert.equal((await db.query("select from study_sessions where id=any($1)", [ids])).rowCount, 0);
  });
  await check("running ID rejects direct study_sessions insert", async () => {
    const row = await start();
    await asUser(db, owner, () => expectThrows(db,
      () => db.query(manual, [row.session_id, owner, a]), "running ID",
      { code: "P0001", message: /^Session is still running$/ }));
    assert.deepEqual(await one("select * from get_active_session()"), row);
  });
  await check("same-ID retry returns original row and one event", async () => {
    const row = await start();
    assert.deepEqual(await start(a, row.session_id), row);
    assert.equal((await db.query("select from session_events where session_id=$1", [row.session_id])).rowCount, 1);
  });
  await check("repeated stop saves once", async () => {
    const { session_id: id } = await start();
    for (let i = 0; i < 2; i++) assert.equal((await one(stopSql, [id])).id, id);
    await saved(id);
  });
  for (const op of ["read", "next start", "heartbeat"]) {
    await check("six-hour expiry on " + op + " saves 21600 seconds once", async () => {
      const { session_id: id } = await start();
      await db.query(`update active_sessions set started_at=now()-interval '7 hours',
        state_since=now()-interval '7 hours' where session_id=$1`, [id]);
      if (op === "next start") {
        const next = await start(b);
        assert.equal(next.team_id, b);
        assert.deepEqual(await start(b, next.session_id), next);
      } else {
        for (let i = 0; i < 2; i++) {
          if (op === "read") assert.equal((await one(read)).idle, true);
          else assert.equal((await one(beat, [id])).id, null);
        }
      }
      assert.equal((await saved(id)).focus_seconds, 21600);
      assert.equal((await one("select count(*)::int n from notifications where type='timer_capped'")).n, 1);
    });
  }
  await check("heartbeat refreshes only matching presence", async () => {
    const { session_id: id } = await start();
    const stamp = async () => (await one(
      "select (extract(epoch from updated_at)*1000000)::bigint as us from live_status where user_id=$1", [owner])).us;
    const before = await stamp();
    assert.equal((await one(beat, [randomUUID()])).id, id);
    assert.equal(await stamp(), before);
    assert.equal((await one(beat, [id])).id, id);
    assert.ok(BigInt(await stamp()) > BigInt(before));
  });
  await check("open break caps at 7200 seconds", async () => {
    const { session_id: id } = await start();
    await one("select take_break($1,0)", [id]);
    await db.query(`update active_sessions set started_at=now()-interval '4 hours',
      state_since=now()-interval '3 hours' where session_id=$1`, [id]);
    assert.equal((await one(read)).idle, true);
    const row = await saved(id);
    assert.equal(row.break_seconds, 7200);
    assert.equal(row.focus_seconds, 3600);
  });
  for (const [label, sql, args, actor] of [
    ["leave", "select leave_team($1)", [a], owner],
    ["admin removal", removeSql, [a, owner], admin],
    ["soft delete", "select soft_delete_team($1,'Timer')", [a], admin],
  ]) {
    if (label !== "soft delete") {
      await check(label + " after resume accepts only a valid earlier offline stop", async () => {
        const { session_id: id } = await start();
        await one("select take_break($1,0)", [id]);
        await one("select resume_session($1,1)", [id]);
        await db.query(`update active_sessions set started_at=now()-interval '40 minutes',
          state_since=now()-interval '10 minutes', breaks=interval '5 minutes' where session_id=$1`, [id]);
        await db.query(`update session_events set occurred_at=now()-
          (case seq when 0 then 40 when 1 then 15 else 10 end)*interval '1 minute'
          where session_id=$1`, [id]);
        await one(sql, args, actor);
        await reject(offline, [id, "-11 minutes"]);
        await one(offline, [id, "-5 minutes"]);
        await one(stopSql, [id]);
        const row = await saved(id);
        assert.equal(row.break_seconds, 300);
        assert.equal(row.focus_seconds, 1800);
        assert.equal(row.break_count, 1);
      });
      await check(label + " preserves another team's active timer", async () => {
        const row = await start(b);
        await one(sql, args, actor);
        assert.deepEqual(await one("select * from get_active_session()"), row);
      });
      await check(label + " and server stop roll back together", async () => {
        const row = await start();
        await db.query("savepoint departure");
        await one(sql, args, actor);
        await saved(row.session_id);
        assert.equal((await one(`select ended_at between started_at and clock_timestamp() as valid
          from study_sessions where id=$1`, [row.session_id])).valid, true);
        await db.query("rollback to departure");
        assert.deepEqual(await one("select * from get_active_session()"), row);
        assert.equal((await one("select is_team_member($1) as member", [a])).member, true);
      });
      for (const paused of [false, true]) {
        await check(label + (paused ? " paused" : " running") + " caps, then only shortens", async () => {
          const { session_id: id } = await start();
          if (paused) await one("select take_break($1,0)", [id]);
          await backdate(id, paused ? "4 hours" : "7 hours", paused ? "3 hours" : null);
          await one(sql, args, actor);
          const initial = await saved(id);
          assert.equal(initial.focus_seconds, paused ? 3600 : 21600);
          assert.equal(initial.break_seconds, paused ? 7200 : 0);
          await deny(startSql, [a, null, randomUUID()]);
          await deny(offline, [id, "-2 hours"], admin);
          for (const offset of ["-8 hours", "-30 minutes", "1 hour"]) await reject(offline, [id, offset]);
          if (paused) await reject(offline, [id, "-210 minutes"]);
          const next = await start(b);
          for (const offset of ["-2 hours", "-2 hours", "-90 minutes"]) {
            assert.equal((await one(offline, [id, offset])).id, id);
            assert.equal((await one(stopSql, [id])).id, id);
            const row = await saved(id);
            assert.equal(row.focus_seconds, paused ? 3600 : 18000);
            assert.equal(row.break_seconds, paused ? 3600 : 0);
            assert.equal((await one(`select e.occurred_at=s.ended_at and s.ended_at=now()-interval '2 hours' as valid
              from session_events e join study_sessions s on e.session_id=s.id
              where e.session_id=$1 and e.event_type='stop'`, [id])).valid, true);
          }
          assert.deepEqual(await one("select * from get_active_session()"), next);
        });
      }
    }
    await check(label + " saves the member's timer", async () => {
      const { session_id: id } = await start();
      await one(sql, args, actor);
      assert.equal((await one("select is_team_member($1) as member", [a])).member, false);
      await saved(id);
      await deny(startSql, [a, null, randomUUID()]);
      assert.equal((await db.query("select from live_status where user_id=$1", [owner])).rowCount, 0);
    });
  }
  await check("hard delete drops running session", async () => {
    const { session_id: id } = await start();
    assert.equal((await db.query("delete from teams where id=$1", [a])).rowCount, 1);
    for (const table of ["active_sessions", "study_sessions", "session_events"]) {
      const key = table === "study_sessions" ? "id" : "session_id";
      assert.equal((await db.query(`select from ${table} where ${key}=$1`, [id])).rowCount, 0);
    }
  });
  await check("direct active and presence writes denied", async () => {
    await start();
    for (const sql of ["insert into active_sessions default values", "update active_sessions set seq=9",
      "delete from active_sessions", "insert into live_status default values", "update live_status set state='idle'"]) {
      await deny(sql, []);
    }
  });
  await check("only authenticated can heartbeat and internal helpers stay private", async () => {
    for (const role of ["anon", "authenticated", "service_role"]) {
      const { rows } = await db.query(`select
        has_function_privilege($1, 'public.heartbeat_session(uuid)', 'execute') as heartbeat,
        has_function_privilege($1, 'public.timer_step(text,uuid,uuid,integer,timestamptz)', 'execute') as step,
        has_function_privilege($1, 'public.finish_timer(public.active_sessions,timestamptz,boolean)', 'execute') as finish,
        has_function_privilege($1, 'public.finish_member_timer()', 'execute') as removal`, [role]);
      assert.deepEqual(rows, [{ heartbeat: role === "authenticated", step: false, finish: false, removal: false }]);
    }
  });
  await check("active_sessions published to realtime", async () => {
    assert.equal((await db.query(`select from pg_publication_tables where pubname='supabase_realtime'
      and schemaname='public' and tablename='active_sessions'`)).rowCount, 1);
  });

  workers.push(await connectDb());
  workers.push(await connectDb());
  assert.notEqual(workers[0].processID, workers[1].processID);
  async function repeat(label, run) {
    if (!selected(label)) return;
    let passed = 0;
    const failures = new Map();
    for (let i = 0; i < 50; i++) {
      try {
        await run(i);
        passed++;
      } catch (error) {
        stopOnLockError(error);
        const reason = error.message.replace(/\s+/g, " ");
        failures.set(reason, (failures.get(reason) ?? 0) + 1);
        process.exitCode = 1;
      }
    }
    console.log("[Phase 3]", label, passed + "/50");
    for (const [reason, count] of failures) {
      console.error("[Phase 3] FAIL", label, count + "/50 failures", reason);
    }
    if (passed > 0 && passed < 50) throw Error("Inconsistent race results: " + label);
  }

  async function transaction(run) {
    await db.query("begin");
    try {
      const result = await run();
      await db.query("commit");
      return result;
    } catch (error) {
      await db.query("rollback");
      throw error;
    }
  }

  await check("running ID blocks second connection during open start then rejects insert", async () => {
    const [starter, writer] = workers;
    const id = randomUUID();
    let pending;
    try {
      for (const worker of workers) {
        await worker.query("begin");
        await worker.query("set local statement_timeout='15s'");
      }
      await asUser(starter, owner, () => starter.query(startSql, [a, null, id]));
      await writer.query("set local role authenticated");
      await writer.query("select set_config('request.jwt.claims',$1,true)",
        [JSON.stringify({ sub: owner, role: "authenticated" })]);
      pending = writer.query(manual, [id, owner, a]).then(() => null, error => error);
      const deadline = Date.now() + 5000;
      for (;;) {
        const { rows: [row] } = await db.query(
          "select $1::int=any(pg_blocking_pids($2)) as blocked", [starter.processID, writer.processID]);
        if (row.blocked) break;
        const early = await Promise.race([pending, new Promise(resolve => setTimeout(resolve, 15, false))]);
        if (early !== false) throw early ?? Error("manual insert succeeded before start committed");
        assert.ok(Date.now() < deadline, "writer never blocked on starter");
      }
      await starter.query("commit");
      const error = await pending;
      stopOnLockError(error);
      assert.equal(error?.code, "P0001");
      assert.equal(error.message, "Session is still running");
      assert.equal((await db.query("select from study_sessions where id=$1", [id])).rowCount, 0);
    } finally {
      await starter.query("rollback");
      await pending;
      await writer.query("rollback");
      if ((await db.query("select from active_sessions where session_id=$1", [id])).rowCount) {
        await transaction(() => one(stopSql, [id]));
      }
    }
  }, true);

  await repeat("concurrent starts", async i => {
    const ids = [randomUUID(), randomUUID()];
    const teams = i % 2 ? [b, a] : [a, b];
    const outcomes = await race(...teams.map((team, j) => [startSql, [team, null, ids[j]]]));
    const winners = outcomes.filter(result => result.row);
    assert.equal(winners.length, 1);
    const { team_id, session_id } = winners[0].row;
    const winner = outcomes.indexOf(winners[0]);
    assert.equal(team_id, teams[winner]);
    assert.equal(session_id, ids[winner]);
    const { error } = outcomes.find(result => result.error);
    const actual = await db.query("select team_id,session_id from active_sessions where user_id=$1", [owner]);
    assert.deepEqual(actual.rows, [{ team_id, session_id }]);
    const events = await db.query(
      "select session_id,event_type from session_events where session_id=any($1)", [ids]);
    assert.deepEqual(events.rows, [{ session_id, event_type: "start" }]);
    await transaction(() => one(stopSql, [session_id]));
    await saved(session_id, team_id);
    assert.equal(error.code, "P0001");
    assert.deepEqual(JSON.parse(error.detail), { team_id, session_id });
  });

  const freshTimer = () => transaction(async () => {
    const current = await one("select (get_active_session()).session_id as id");
    if (current.id) await one(stopSql, [current.id]);
    return (await start()).session_id;
  });
  for (const [op, seq] of [["take_break", 0], ["resume_session", 1]]) {
    await repeat(op + " commits before stale stop", async () => {
      const id = await freshTimer();
      if (seq === 1) await transaction(() => one("select take_break($1,0)", [id]));
      // race() queues both connections at the same advisory lock in this order.
      // The first transaction releases the lock only on commit.
      const [change, stale] = await race(
        [`select * from public.${op}($1,$2)`, [id, seq]],
        ["select public.stop_session($1,$2::integer)", [id, seq]]
      );
      assert.ifError(change.error);
      assert.equal(change.row.seq, seq + 1);
      assert.equal(stale.error?.code, "22023");
      assert.equal(stale.error.message, "Stale timer transition");
      const active = await db.query("select * from active_sessions where session_id=$1", [id]);
      assert.deepEqual(active.rows, [change.row]);
      assert.equal((await db.query("select from study_sessions where id=$1", [id])).rowCount, 0);
      assert.equal((await db.query("select from session_events where session_id=$1", [id])).rowCount, seq + 2);
      await transaction(async () => {
        for (let i = 0; i < 2; i++) {
          assert.equal((await one("select stop_session($1,$2::integer) as id", [id, seq + 1])).id, id);
        }
        await saved(id);
      });
    });
  }
  await check("concurrent stops save once", async () => {
    const id = await freshTimer();
    const outcomes = await race([stopSql, [id]], [stopSql, [id]]);
    for (const result of outcomes) {
      assert.ifError(result.error);
      assert.equal(result.row.id, id);
    }
    await saved(id);
  }, true);
  await repeat("concurrent break and removal", async i => {
    await db.query(`insert into team_members(team_id,user_id,role) values ($1,$2,'member')
      on conflict (team_id,user_id) do nothing`, [a, owner]);
    const id = await freshTimer();
    const calls = {
      member: ["select * from take_break($1,0)", [id]],
      admin: [removeSql, [a, owner], admin],
    };
    const removalFirst = i % 2 === 1;
    const roles = removalFirst ? ["admin", "member"] : ["member", "admin"];
    const outcomes = await race(...roles.map(role => calls[role]));
    const results = Object.fromEntries(roles.map((role, j) => [role, outcomes[j]]));
    assert.ifError(results.admin.error);
    if (removalFirst) {
      assert.equal(results.member.error?.code, "42501");
      assert.equal(results.member.error.message, "No matching session");
    } else {
      assert.ifError(results.member.error);
      assert.equal(results.member.row.state, "break");
    }
    assert.equal((await saved(id)).break_count, removalFirst ? 0 : 1);
    assert.equal((await db.query("select from team_members where user_id=$1 and team_id=$2", [owner, a])).rowCount, 0);
  });
} finally {
  try {
    await db.query("rollback");
    await Promise.all(workers.map(worker => worker.end()));
    if (committed) {
      await db.query("begin");
      await db.query("delete from teams where id=any($1)", [[a, b]]);
      await db.query("delete from auth.users where id=any($1)", [users]);
      await db.query("commit");
    }
  } finally {
    await db.end();
  }
}
