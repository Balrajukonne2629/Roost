import assert from "node:assert/strict";
import { connectDb } from "./db-common.mjs";
import { USERS, asUser, expectThrows, seedTestUsers } from "./rls-harness.mjs";

const client = await connectDb();
const { alice, bob, carol, dave } = USERS;
const request = "select * from public.request_to_join_team($1)";
const approve = "select * from public.review_join_request($1, true)";
const failures = [];

async function one(user, sql, params = []) {
  const { rows } = await asUser(client, user, () => client.query(sql, params));
  assert.equal(rows.length, 1);
  return rows[0];
}

function denied(user, sql, params, label) {
  return asUser(client, user, () =>
    expectThrows(client, () => client.query(sql, params), label, { code: "P0001" })
  );
}

// Isolate each scenario, even if an input unexpectedly creates a pending request.
async function check(label, run) {
  await client.query("savepoint join_case");
  try {
    await run();
    console.log("[Phase 3] PASS", label);
  } catch (error) {
    failures.push(`FAIL ${label} - ${error.message}`);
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

// Roll back before asUser resets the role so a failed request reports its own SQLSTATE.
async function additionalRequest(user, target) {
  return asUser(client, user, async () => {
    await client.query("savepoint member_request");
    try {
      const { rows: [row] } = await client.query(request, [target.join_code]);
      assert.equal(row.team_id, target.id);
      assert.equal(row.user_id, user);
      assert.equal(row.status, "pending");
      return row.id;
    } catch (error) {
      await client.query("rollback to member_request");
      throw error;
    } finally {
      await client.query("release member_request");
    }
  });
}

try {
  await client.query("begin");
  await seedTestUsers(client);
  const team = await one(alice, "select * from public.create_team('Alpha','join-alpha')");
  const other = await one(carol, "select * from public.create_team('Bravo','join-bravo')");
  const wrong = await one(bob, "select public.generate_join_code() as code");
  assert.notEqual(wrong.code, team.join_code);
  assert.notEqual(wrong.code, other.join_code);

  await check("create and reset store eight uppercase hex digits", async () => {
    assert.match(team.join_code, /^[0-9A-F]{8}$/);
    const { code } = await one(alice, "select public.reset_join_code($1) as code", [team.id]);
    assert.match(code, /^[0-9A-F]{8}$/);
    const stored = await one(alice, "select join_code from public.teams where id=$1", [team.id]);
    assert.equal(stored.join_code, code);
  });
  await check("anon cannot execute request_to_join_team (42501)", async () => {
    await client.query("set local role anon");
    await expectThrows(client, () => client.query(request, [team.join_code]), "anon execute", {
      code: "42501",
      message: /permission denied for function request_to_join_team/,
    });
  });
  await check("duplicate pending requests rejected for the same team (23505)", async () => {
    const first = await pending(bob, team);
    // Establish a pending row in each team before checking both duplicates.
    const second = await additionalRequest(bob, other);
    for (const target of [team, other]) {
      const error = await asUser(client, bob, () =>
        expectThrows(client, () => client.query(request, [target.join_code]), "duplicate", {
          code: "23505",
        })
      );
      assert.equal(error.constraint, "join_requests_one_pending_per_user");
    }
    await one(bob, "update join_requests set status='cancelled' where id=$1 returning id", [second]);
    const current = await one(bob, "select id from public.join_requests where status='pending'");
    assert.equal(current.id, first);
  });

  await check("valid code creates only a pending request", () => pending(bob, team));
  await check("trimmed lowercase code works", () =>
    pending(bob, team, " " + team.join_code.toLowerCase() + " ")
  );
  await check("existing team slug rejected", () => denied(bob, request, [team.slug], "team slug"));
  await check("team UUID rejected", () => denied(bob, request, [team.id], "team UUID"));
  await check("wrong code rejected", () => denied(bob, request, [wrong.code], "wrong code"));
  await check("wrong code and nonexistent team give the same generic error", async () => {
    const invalid = await denied(bob, request, [wrong.code], "wrong code");
    const missing = await denied(bob, request, ["no-such-team"], "missing team");
    assert.equal(invalid.code, missing.code);
    assert.equal(invalid.message, missing.message);
    assert.equal(invalid.message, "Invalid join code");
  });
  await check("soft-deleted team code rejected", async () => {
    await one(carol, "select public.soft_delete_team($1, $2)", [other.id, other.name]);
    const deleted = await denied(bob, request, [other.join_code], "deleted team");
    const invalid = await denied(bob, request, [wrong.code], "wrong code");
    assert.equal(deleted.message, invalid.message);
  });
  await check("existing member may request another team", async () => {
    await additionalRequest(carol, team);
  });
  await check("existing member cannot request their own team", async () => {
    const error = await denied(carol, request, [other.join_code], "already a member");
    assert.equal(error.message, "Already a member of this team");
  });
  await check("reset invalidates old code and permits new code", async () => {
    const { code } = await one(alice, "select public.reset_join_code($1) as code", [team.id]);
    assert.notEqual(code, team.join_code);
    await denied(bob, request, [team.join_code], "old code");
    await pending(bob, team, code);
  });

  const id = await pending(bob, team);
  await check("admin approval grants membership", async () => {
    const reviewed = await one(alice, approve, [id]);
    assert.equal(reviewed.status, "approved");
    const { active } = await one(bob, "select public.is_team_member($1) as active", [team.id]);
    assert.equal(active, true);
  });
  await one(alice, approve, [id]);
  await check("non-admin cannot approve another applicant", async () => {
    const applicant = await pending(dave, team);
    const error = await denied(bob, approve, [applicant], "non-admin approval");
    assert.equal(error.message, "Admin required");
    const { status } = await one(dave, "select status from join_requests where id=$1", [applicant]);
    assert.equal(status, "pending");
  });
  await check("removed member may request again", async () => {
    await one(alice, "select public.remove_team_member($1,$2)", [team.id, bob]);
    await pending(bob, team);
  });
  await check("departed member may request again", async () => {
    await one(bob, "select public.leave_team()");
    await pending(bob, team);
  });
  console.log("[Phase 3] Join-code failures:", failures.length);
  for (const failure of failures) console.log("[Phase 3]", failure);
  if (failures.length) process.exitCode = 1;
} finally {
  await client.query("rollback");
  await client.end();
}
