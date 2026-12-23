import assert from "node:assert/strict";
import { connectDb } from "./db-common.mjs";
import { USERS, asUser, expectThrows, seedTestUsers } from "./rls-harness.mjs";

const client = await connectDb();
const { alice, bob, carol, dave } = USERS;
const request = "select * from public.request_to_join_team($1)";
const approve = "select * from public.review_join_request($1, true)";
const failures = { 3: [], 4: [], 6: [] };

async function one(user, sql, params = []) {
  // Recover before asUser resets the role so the original database error is reported.
  const { rows } = await asUser(client, user, async () => {
    await client.query("savepoint statement_case");
    try {
      return await client.query(sql, params);
    } catch (error) {
      await client.query("rollback to statement_case");
      throw error;
    } finally {
      await client.query("release statement_case");
    }
  });
  assert.equal(rows.length, 1);
  return rows[0];
}

function denied(user, sql, params, label) {
  return asUser(client, user, () =>
    expectThrows(client, () => client.query(sql, params), label, { code: "P0001" })
  );
}

// Isolate each scenario, even if an input unexpectedly creates a pending request.
async function check(phase, label, run) {
  await client.query("savepoint join_case");
  try {
    await run();
    console.log(`[Phase ${phase}] PASS`, label);
  } catch (error) {
    failures[phase].push(error.fixture
      ? `FAIL fixture: second membership rejected - ${label}`
      : `FAIL ${label} - ${error.message}`);
  } finally {
    await client.query("rollback to join_case");
    await client.query("release join_case");
  }
}

async function pending(user, team, code = team.join_code) {
  const row = await one(user, request, [code]);
  assert.equal(row.team_id, team.id);
  assert.equal(row.user_id, user);
  assert.equal(row.status, "pending");
  assert.equal((await one(user, "select public.is_team_member($1) as active", [team.id])).active, false);
  return row.id;
}

try {
  await client.query("begin");
  await seedTestUsers(client);
  const team = await one(alice, "select * from public.create_team('Alpha','join-alpha')");
  const other = await one(carol, "select * from public.create_team('Bravo','join-bravo')");
  async function checkPending(ids) {
    const { rows } = await asUser(client, bob, () => client.query(
      "select id from public.join_requests where user_id=$1 and status='pending'", [bob]
    ));
    assert.deepEqual(rows.map(row => row.id).sort(), [...ids].sort());
  }

  await check(3, "same-team duplicate rejected (23505), original retained", async () => {
    const first = await pending(bob, team);
    const error = await asUser(client, bob, () =>
      expectThrows(client, () => client.query(request, [team.join_code]), "duplicate", { code: "23505" }));
    assert.equal(error.constraint, "join_requests_one_pending_per_user");
    await checkPending([first]);
  });
  await check(3, "distinct teams can both have pending requests", async () => {
    const first = await pending(bob, team);
    const second = await pending(bob, other);
    await checkPending([first, second]);
    await one(alice, approve, [first]);
    await checkPending([second]);
    await one(carol, approve, [second]);
    await checkPending([]);
    assert.equal((await one(bob, "select count(*)::int as n from team_members where user_id=$1", [bob])).n, 2);
  });

  // Keep request capacity independent of create_team's membership checks.
  const { rows: extra } = await client.query(
    `insert into teams(name,slug,join_code,created_by)
     select 'Capacity','join-cap-' || n,public.generate_join_code(),$1
     from generate_series(1,4) n returning id,join_code`, [alice]);
  const teams = [team, other, ...extra];
  await check(3, "five pending allowed, sixth denied, cancellation frees one slot", async () => {
    const ids = [];
    for (const target of teams.slice(0, 5)) ids.push(await pending(bob, target));
    await checkPending(ids);
    await denied(bob, request, [teams[5].join_code], "sixth pending request");
    await checkPending(ids);
    await pending(dave, teams[5]);
    await one(bob, "update join_requests set status='cancelled' where id=$1 returning id", [ids.shift()]);
    ids.push(await pending(bob, teams[5]));
    await checkPending(ids);
  });

  const insertMember = "insert into team_members(team_id,user_id) values ($1,$2)";
  async function addMembership(id) {
    try {
      await client.query(insertMember, [id, bob]);
    } catch (error) {
      if (error.constraint === "team_members_user_id_key") error.fixture = true;
      throw error;
    }
  }
  async function fillMemberships(count) {
    for (const target of teams.slice(0, count)) {
      await addMembership(target.id);
    }
  }
  async function memberships(expected) {
    const { rows } = await asUser(client, bob, () =>
      client.query("select team_id from team_members where user_id=$1", [bob]));
    assert.deepEqual(rows.map(row => row.team_id).sort(), expected.map(t => t.id).sort());
  }
  await check(3, "membership insert allows five teams and blocks six even outside RPCs", async () => {
    await fillMemberships(5);
    await memberships(teams.slice(0, 5));
    await expectThrows(client, () => client.query(insertMember, [teams[5].id, bob]),
      "sixth membership", { code: "P0001" });
  });

  for (const path of ["approval", "invite", "creation"]) {
    await check(3, "sixth membership denied via " + path, async () => {
      const id = await pending(bob, team);
      const invite = await one(alice,
        "insert into invites(team_id,email,invited_by) values ($1,'bob@roost-test.local',$2) returning id",
        [team.id, alice]);
      for (const target of teams.slice(1)) await addMembership(target.id);
      if (path === "approval") await denied(alice, approve, [id], path);
      if (path === "invite") await denied(bob, "select accept_invite($1)", [invite.id], path);
      if (path === "creation") await denied(bob, "select create_team('Sixth','sixth')", [], path);
      await memberships(teams.slice(1));
      await checkPending([id]);
      assert.equal((await one(bob, "select status from invites where id=$1", [invite.id])).status, "pending");
    });
  }

  await check(3, "legacy leave rejects ambiguous membership", async () => {
    await fillMemberships(2);
    const error = await denied(bob, "select leave_team()", [], "ambiguous leave");
    assert.equal(error.message, "Specify team");
    await memberships([team, other]);
  });
  await check(3, "targeted leave preserves the second membership", async () => {
    await fillMemberships(2);
    await one(bob, "select leave_team($1)", [team.id]);
    await memberships([other]);
    await one(bob, "select leave_team()");
    await memberships([]);
  });
  await check(3, "removal preserves the second membership", async () => {
    await fillMemberships(2);
    await one(alice, "select remove_team_member($1,$2)", [team.id, bob]);
    await memberships([other]);
  });

  const startSession = "select session_id from public.start_session($1,'Study')";
  await check(4, "second running session denied across teams", async () => {
    await fillMemberships(2);
    await one(bob, startSession, [team.id]);
    await asUser(client, bob, async () => {
      const error = await expectThrows(client, () => client.query(startSession, [other.id]),
        "second running session");
      assert.ok(["23505", "P0001", "23514"].includes(error.code), error.message);
    });
  });

  await check(4, "leave saves the running session for that team", async () => {
    const id = await pending(bob, team);
    await one(alice, approve, [id]);
    const start = await one(bob, startSession, [team.id]);
    await one(bob, "select leave_team()");
    const saved = await one(bob, "select team_id,focus_seconds from study_sessions where id=$1", [start.session_id]);
    assert.equal(saved.team_id, team.id);
    assert.ok(saved.focus_seconds > 0);
  });

  await check(3, "existing member accepts another team's invite", async () => {
    await fillMemberships(1);
    const invite = await one(carol,
      "insert into invites(team_id,email,invited_by) values ($1,'bob@roost-test.local',$2) returning id",
      [other.id, carol]);
    await one(bob, "select accept_invite($1)", [invite.id]);
    await memberships([team, other]);
  });

  await check(6, "team notes shared and personal notes excluded from search", async () => {
    const id = await pending(bob, team);
    await one(alice, approve, [id]);
    await one(bob, `insert into tasks(creator_id,team_id,scope,title,notes)
      values ($1,$2,'team','Shared','sharedmarker') returning id`, [bob, team.id]);
    await one(bob, `insert into tasks(creator_id,team_id,scope,title,notes)
      values ($1,$2,'personal','Private','privatemarker') returning id`, [bob, team.id]);
    const search = "select count(*)::int as n from search_team_items($1,$2) where entity_type='task'";
    assert.equal((await one(alice, search, [team.id, "sharedmarker"])).n, 1);
    for (const user of [alice, bob]) {
      assert.equal((await one(user, search, [team.id, "privatemarker"])).n, 0);
    }
  });

  await check(3, "cancelled request does not block reapplying to the same team", async () => {
    const id = await pending(bob, team);
    await one(bob, "update join_requests set status='cancelled' where id=$1 returning id", [id]);
    await checkPending([await pending(bob, team)]);
  });

  await check(3, "create_team preserves unrelated pending request", async () => {
    const id = await pending(bob, team);
    await one(bob, "select * from public.create_team('Gamma','join-gamma')");
    await checkPending([id]);
  });

  await check(3, "accept_invite preserves unrelated pending request", async () => {
    const id = await pending(bob, team);
    const invite = await one(carol,
      "insert into invites(team_id,email,invited_by) values ($1,'bob@roost-test.local',$2) returning id",
      [other.id, carol]);
    await one(bob, "select public.accept_invite($1)", [invite.id]);
    await checkPending([id]);
  });

  // Tests with no second membership dependency must still run on 0023.
  const task = (user, target, title) => one(user,
    "insert into tasks(team_id,creator_id,title) values ($1,$2,$3) returning id", [target.id, user, title]);
  await check(3, "B-only user cannot read or change A tasks", async () => {
    const a = await task(alice, team, "Alpha");
    const b = await task(carol, other, "Beta");
    const { rows } = await asUser(client, carol, () => client.query(
      "select id from tasks where id=any($1)", [[a.id, b.id]]));
    assert.deepEqual(rows, [b]);
    await blocked("update tasks set title='Changed' where id=$1", [a.id], carol);
    await blocked("delete from tasks where id=$1", [a.id], carol);
    await blocked("insert into tasks(team_id,creator_id,title) values ($1,$2,'No')", [team.id, carol], carol);
  });
  await check(3, "dual member reads and writes A and B independently", async () => {
    await fillMemberships(2);
    for (const target of [team, other]) await task(bob, target, target.name);
    for (const target of [team, other]) {
      const updated = await one(bob,
        "update tasks set title=title||' edited' where team_id=$1 and creator_id=$2 returning title",
        [target.id, bob]);
      assert.equal(updated.title, target.name + " edited");
    }
    for (const target of [team, other]) {
      assert.equal((await one(bob, "select title from tasks where team_id=$1 and creator_id=$2",
        [target.id, bob])).title, target.name + " edited");
    }
  });
  await check(3, "legacy leave rejects zero memberships", async () => {
    const error = await denied(bob, "select leave_team()", [], "no membership");
    assert.equal(error.message, "Specify team");
  });
  await check(3, "legacy leave succeeds with exactly one team", async () => {
    await fillMemberships(1);
    await one(bob, "select leave_team()");
    await memberships([]);
  });
  await check(3, "targeted leave works with one team", async () => {
    await fillMemberships(1);
    await one(bob, "select leave_team($1)", [team.id]);
    await memberships([]);
  });
  await check(3, "A admin has only member permissions in B", async () => {
    await fillMemberships(2);
    await one(alice, "select set_member_role($1,$2,'admin')", [team.id, bob]);
    await one(bob, "select reset_join_code($1)", [team.id]);
    await denied(bob, "select reset_join_code($1)", [other.id], "B reset");
    await denied(bob, "select set_member_role($1,$2,'admin')", [other.id, bob], "B promotion");
    await denied(bob, "select remove_team_member($1,$2)", [other.id, carol], "B removal");
    await denied(bob, "select soft_delete_team($1,$2)", [other.id, other.name], "B deletion");
    const applicant = await pending(dave, other);
    await denied(bob, approve, [applicant], "B approval");
  });
  await check(3, "last admin is counted per team", async () => {
    await fillMemberships(2);
    await one(alice, "select set_member_role($1,$2,'admin')", [team.id, bob]);
    await one(alice, "select leave_team($1)", [team.id]);
    await one(carol, "select set_member_role($1,$2,'admin')", [other.id, bob]);
    const error = await denied(bob, "select leave_team($1)", [team.id], "sole admin A");
    assert.match(error.message, /last admin/i);
    await one(bob, "select leave_team($1)", [other.id]);
    await memberships([team]);
  });

  // Only a filtered write or an explicit authorization denial counts as blocked.
  async function blocked(sql, args, user = bob) {
    await asUser(client, user, async () => {
      await client.query("savepoint blocked_write");
      try {
        assert.equal((await client.query(sql, args)).rowCount, 0, sql);
      } catch (error) {
        await client.query("rollback to blocked_write");
        if (error.code !== "42501") throw error;
      } finally {
        await client.query("release blocked_write");
      }
    });
  }

  // Static SQL fragments only. Every fixture is inserted before testing UPDATE.
  const fixtures = {
    activities: ["user_id,name,normalized_key", "$2,'Math','math'"],
    announcements: ["author_id,title,body", "$2,'News','Body'"],
    calendar_events: ["creator_id,title,starts_at", "$2,'Meeting',now()"],
    chat_messages: ["user_id,body", "$2,'Message'"],
    email_logs: ["user_id,recipient_email,template,subject,status", "$2,'bob@roost-test.local','announcement','Test','sent'"],
    goals: ["user_id,kind,target_hours,starts_on,ends_on", "$2,'weekly_hours',5,current_date,current_date+6"],
    invites: ["invited_by,email", "$2,'bob@roost-test.local'"],
    join_requests: ["user_id", "$2"],
    live_status: ["user_id,state", "$2,'idle'"],
    notifications: ["user_id,type,title", "$2,'test','Note'"],
    projects: ["created_by,name", "$2,'Project'"],
    session_events: null, // Seed via the authenticated start RPC.
    study_sessions: ["user_id,id,subject,started_at,ended_at,focus_seconds",
      "$2,gen_random_uuid(),'Math',now()-interval '1 hour',now(),3600"],
    task_comments: ["user_id,body,task_id", "$2,'Comment',$3"],
    tasks: ["creator_id,title", "$2,'Shared'"],
    team_goals: ["updated_by,weekly_target_hours", "$2,10"],
    team_members: ["user_id", "$2"],
    vault_items: ["uploader_id,kind,title,url", "$2,'link','Site','https://example.com'"],
  };
  async function seed(table, target, user = bob, parent = []) {
    if (table === "session_events") {
      const start = await one(user, "select session_id from start_session($1,'Math')", [target.id]);
      const { id } = await one(user, "select id from session_events where session_id=$1", [start.session_id]);
      return { key: "id", id };
    }
    const [columns, values] = fixtures[table];
    const key = ["live_status", "team_members"].includes(table) ? "user_id" : "id";
    const { rows: [row] } = await client.query(
      `insert into ${table}(team_id,${columns}) values ($1,${values}) returning ${key} as id`,
      [target.id, user, ...parent]);
    return { key, id: row.id };
  }
  await check(3, "hard delete retains email logs and clears their team_id", async () => {
    const log = await seed("email_logs", team);
    const deleted = await client.query("delete from public.teams where id=$1 returning id", [team.id]);
    assert.deepEqual(deleted.rows, [{ id: team.id }]);
    const saved = await client.query("select team_id from public.email_logs where id=$1", [log.id]);
    assert.deepEqual(saved.rows, [{ team_id: null }]);
  });
  await check(3, "authenticated user cannot clear or retag email_logs.team_id", async () => {
    const log = await seed("email_logs", team);
    const read = "select team_id from public.email_logs where id=$1";
    assert.equal((await one(bob, read, [log.id])).team_id, team.id);
    for (const target of [null, other.id]) {
      await blocked("update public.email_logs set team_id=$2 where id=$1", [log.id, target]);
      assert.equal((await one(bob, read, [log.id])).team_id, team.id);
    }
  });
  for (const table of Object.keys(fixtures)) {
    await check(3, table + " rejects A to B team_id change", async () => {
      await fillMemberships(2);
      for (const target of [team, other]) {
        await client.query("update team_members set role='admin' where team_id=$1 and user_id=$2", [target.id, bob]);
      }
      // A separate member avoids a duplicate-key failure masking a move.
      const parent = table === "task_comments" ? [(await task(bob, team, "A")).id] : [];
      const { key, id } = await seed(table, team, table === "team_members" ? dave : bob, parent);
      const args = [other.id, id];
      let extraSet = "";
      if (table === "task_comments") {
        args.push((await task(bob, other, "B")).id);
        extraSet = ", task_id=$3";
      }
      if (table === "invites") extraSet = ", status='declined'";
      if (table === "join_requests") extraSet = ", status='cancelled'";
      await blocked(`update ${table} set team_id=$1${extraSet} where ${key}=$2`, args);
      const { rows } = await client.query(`select team_id from ${table} where ${key}=$1`, [id]);
      assert.deepEqual(rows, [{ team_id: team.id }]);
    });
  }
  for (const [table, fk, parent] of [
    ["project_members", "project_id", "projects"],
    ["task_assignees", "task_id", "tasks"],
    ["chat_reactions", "message_id", "chat_messages"],
  ]) {
    await check(3, table + " rejects reparenting from A to B", async () => {
      await fillMemberships(2);
      const a = await seed(parent, team);
      const b = await seed(parent, other);
      const emoji = table === "chat_reactions";
      await client.query(`insert into ${table}(${fk},user_id${emoji ? ",emoji" : ""})
        values ($1,$2${emoji ? ",'thumbsup'" : ""})`, [a.id, bob]);
      await blocked(`update ${table} set ${fk}=$1 where ${fk}=$2 and user_id=$3`, [b.id, a.id, bob]);
    });
  }
  for (const table of ["study_sessions", "goals", "tasks"]) {
    await check(3, "two active memberships allow owner deletes in both teams for " + table, async () => {
      await fillMemberships(2);
      for (const target of [team, other]) {
        const row = await seed(table, target);
        await one(bob, `delete from ${table} where id=$1 and team_id=$2 returning id`, [row.id, target.id]);
      }
    });
  }
  for (const table of ["study_sessions", "goals", "announcements", "chat_messages", "projects",
    "tasks", "vault_items", "live_status"]) {
    const migration = ["study_sessions", "goals"].includes(table) ? "0022" : "0023";
    await check(3, migration + " leave A retains B rights for " + table, async () => {
      await fillMemberships(2);
      const a = await seed(table, team);
      const b = table === "live_status" ? null : await seed(table, other);
      await one(bob, "select leave_team($1)", [team.id]);
      await memberships([other]);
      if (!b) {
        assert.equal((await client.query("select 1 from live_status where user_id=$1", [bob])).rowCount, 0);
        // Synthetic stale presence exercises DELETE independently of leave cleanup.
        await seed(table, team);
      }
      const where = `where ${a.key}=$1 and team_id=$2`;
      const args = [a.id, team.id];
      if (migration === "0022") {
        await one(bob, `select id from ${table} ${where}`, args);
        const edit = table === "goals" ? "target_hours=7" : "subject='Edited'";
        await blocked(`update ${table} set ${edit} ${where}`, args);
        await one(bob, `update ${table} set ${edit} ${where} returning id`, [b.id, other.id]);
        if (table === "goals") {
          const insert = "insert into goals(team_id,user_id,kind,target_hours,starts_on,ends_on) " +
            "values ($1,$2,'monthly_hours',12,current_date,current_date+30)";
          await blocked(insert, [team.id, bob]);
          await one(bob, insert + " returning id", [other.id, bob]);
        }
      } else {
        const result = await asUser(client, bob, () => client.query(`select 1 from ${table} ${where}`, args));
        assert.equal(result.rowCount, 0);
      }
      await blocked(`delete from ${table} ${where}`, args);
      if (!b) {
        await client.query("delete from live_status where user_id=$1", [bob]);
        await seed(table, other);
      }
      await one(bob, `delete from ${table} ${where} returning ${a.key}`, [b?.id ?? bob, other.id]);
    });
  }
  await check(3, "personal tasks remain deletable after leaving A while in B", async () => {
    await fillMemberships(2);
    const row = await one(bob,
      "insert into tasks(team_id,creator_id,scope,title) values ($1,$2,'personal','Private') returning id",
      [team.id, bob]);
    await one(bob, "select leave_team($1)", [team.id]);
    await one(bob, "delete from tasks where id=$1 returning id", [row.id]);
  });
} finally {
  await client.query("rollback");
  await client.end();
}

// Other sessions need committed fixtures. Use unique IDs and clean up just those rows.
async function approvalRace() {
  const db = await connectDb();
  const workers = [];
  const ids = Array.from({ length: 6 }, () => crypto.randomUUID());
  const users = Array.from({ length: 3 }, () => crypto.randomUUID());
  const [applicant, ...admins] = users;
  const requests = [crypto.randomUUID(), crypto.randomUUID()];
  let committed = false;
  let results;
  try {
    await db.query("begin");
    for (const user of users) {
      await db.query(`insert into auth.users(id,instance_id,aud,role,email,raw_user_meta_data,created_at,updated_at)
        values ($1,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',$2,'{}',now(),now())`,
        [user, user + "@roost-test.local"]);
    }
    for (const [i, id] of ids.entries()) {
      const creator = i < 4 ? applicant : admins[i - 4];
      await db.query(`insert into teams(id,name,slug,join_code,created_by)
        values ($1,'Race',$2,generate_join_code(),$3)`, [id, "race-" + id.slice(0, 20), creator]);
      await db.query("insert into team_members(team_id,user_id,role) values ($1,$2,'admin')", [id, creator]);
      if (i >= 4) {
        await db.query("insert into join_requests(id,team_id,user_id) values ($1,$2,$3)",
          [requests[i - 4], id, applicant]);
      }
    }
    await db.query("commit");
    committed = true;
    await db.query("begin");
    await db.query("select id from join_requests where id=any($1) for update", [requests]);
    for (const admin of admins) {
      const worker = await connectDb();
      workers.push(worker);
      await worker.query("begin");
      await worker.query("set local statement_timeout='10s'");
      await worker.query("set local role authenticated");
      await worker.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: admin, role: "authenticated", email: admin + "@roost-test.local" }),
      ]);
    }
    results = Promise.allSettled(workers.map(async (worker, i) => {
      try {
        const { rows: [row] } = await worker.query(approve, [requests[i]]);
        await worker.query("commit");
        return row;
      } catch (error) {
        await worker.query("rollback");
        throw error;
      }
    }));
    // Require observed overlap, not just two promises that might run serially.
    const deadline = Date.now() + 5000;
    for (;;) {
      const { rows: [row] } = await db.query(
        "select count(*)::int n from unnest($1::int[]) pid where pg_backend_pid()=any(pg_blocking_pids(pid))",
        [workers.map(worker => worker.processID)]);
      if (row.n === 2) break;
      assert.ok(Date.now() < deadline, "both approvals must wait at the barrier");
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    await db.query("commit");
    const outcomes = await results;
    const winners = outcomes.filter(result => result.status === "fulfilled");
    assert.equal(winners.length, 1, JSON.stringify(outcomes));
    assert.equal(winners[0].value.status, "approved");
    const loser = outcomes.find(result => result.status === "rejected");
    assert.equal(loser.reason.code, "P0001", loser.reason.message);
    const members = await db.query("select team_id from team_members where user_id=$1", [applicant]);
    assert.equal(members.rowCount, 5);
    assert.deepEqual(members.rows.map(row => row.team_id).sort(),
      [...ids.slice(0, 4), winners[0].value.team_id].sort());
    const states = await db.query("select status from join_requests where id=any($1) order by status", [requests]);
    assert.deepEqual(states.rows, [{ status: "approved" }, { status: "pending" }]);
  } finally {
    await db.query("rollback");
    await results;
    await Promise.all(workers.map(worker => worker.end()));
    try {
      if (committed) {
        await db.query("begin");
        await db.query("delete from teams where id=any($1)", [ids]);
        await db.query("delete from auth.users where id=any($1)", [users]);
        await db.query("commit");
      }
    } finally {
      await db.end();
    }
  }
}

try {
  await approvalRace();
  console.log("[Phase 3] PASS concurrent approvals admit exactly one fifth team");
} catch (error) {
  const prefix = error.constraint === "team_members_user_id_key" ? "FAIL fixture: second membership rejected" : "FAIL";
  failures[3].push(`${prefix} - concurrent approvals for fifth and sixth teams - ${error.message}`);
}
for (const [phase, errors] of Object.entries(failures)) {
  console.log(`[Phase ${phase}] Multi-team failures:`, errors.length);
  for (const error of errors) console.log(`[Phase ${phase}]`, error);
  if (errors.length) process.exitCode = 1;
}
