import assert from "node:assert/strict";
import { connectDb } from "./db-common.mjs";
import { USERS, asUser, expectThrows, seedTestUsers } from "./rls-harness.mjs";

const client = await connectDb();
const { alice: admin, bob: creator, carol: outsider, dave: member } = USERS;
let failures = 0;

async function query(user, sql, params = []) {
  const result = await asUser(client, user, () => client.query(sql, params));
  return result.rows;
}

// Roll back every case, including successful deletes and unexpected takeovers.
async function check(label, run) {
  await client.query("savepoint calendar_case");
  try {
    await run();
    console.log("PASS", label);
  } catch (error) {
    failures++;
    console.error("FAIL", label, "-", error.message);
  } finally {
    await client.query("rollback to calendar_case");
    await client.query("release calendar_case");
  }
}

function rejected(label, user, sql, params, message) {
  return check(label, () =>
    asUser(client, user, () =>
      expectThrows(client, () => client.query(sql, params), label, { code: "42501", message })
    )
  );
}

const read = "select id from calendar_events where id=$1";
const edit = "update calendar_events set title='Edited' where id=$1 returning title";
const remove = "delete from calendar_events where id=$1 returning id";
const transfer = "update calendar_events set creator_id=$2 where id=$1";

function count(label, user, sql, id, expected) {
  return check(label, async () => {
    const rows = await query(user, sql, [id]);
    assert.equal(rows.length, expected, "expected " + expected + " rows, got " + rows.length);
  });
}

async function hidden(label, user, id) {
  await count(label + " read", user, read, id, 0);
  await count(label + " edit", user, edit, id, 0);
  await count(label + " delete", user, remove, id, 0);
}

try {
  await client.query("begin");
  await seedTestUsers(client);
  const [team] = await query(admin, "select * from create_team('Alpha','alpha')");
  const [other] = await query(outsider, "select * from create_team('Bravo','bravo')");
  for (const user of [creator, member]) {
    const [request] = await query(user, "select * from request_to_join_team($1)", [team.join_code]);
    await query(admin, "select review_join_request($1,true)", [request.id]);
  }
  async function createEvent(visibility) {
    const [event] = await query(
      creator,
      `insert into calendar_events (team_id,creator_id,visibility,title,starts_at)
       values ($1,$2,$3,'Study',now()) returning id`,
      [team.id, creator, visibility]
    );
    return event.id;
  }
  const shared = await createEvent("team");
  const personal = await createEvent("personal");

  await rejected(
    "member cannot insert for another creator",
    member,
    `insert into calendar_events (team_id,creator_id,visibility,title,starts_at)
     values ($1,$2,'team','Spoof',now())`,
    [team.id, creator]
  );
  // Verify both triggers even if the restricted roles cannot reach them.
  await check("owner-level calendar attribution locks", async () => {
    await expectThrows(client, () => client.query(transfer, [shared, admin]),
      "creator lock", { code: "42501", message: "calendar creator_id is immutable" });
    await expectThrows(client, () => client.query("update calendar_events set team_id=$2 where id=$1",
      [shared, other.id]), "team lock", { code: "42501", message: "team_id is immutable" });
  });
  await check("service_role cannot change creator_id", async () => {
    await client.query("set local role service_role");
    await expectThrows(
      client,
      () => client.query(transfer, [shared, admin]),
      "service_role transfer",
      { code: "42501", message: /calendar creator_id is immutable|permission denied for table calendar_events/ }
    );
  });

  await check("creator edits shared title", async () => {
    assert.deepEqual(await query(creator, edit, [shared]), [{ title: "Edited" }]);
  });
  await rejected("creator transfer denied", creator, transfer, [shared, member]);
  await check("admin edits member shared title and time", async () => {
    const rows = await query(
      admin,
      `update calendar_events set title='Review', starts_at=now()+interval '1 hour'
       where id=$1 returning title, creator_id, starts_at=now()+interval '1 hour' as moved`,
      [shared]
    );
    assert.deepEqual(rows, [{ title: "Review", creator_id: creator, moved: true }]);
  });
  await rejected("admin takeover denied", admin, transfer, [shared, admin]);
  await rejected("admin reassignment denied", admin, transfer, [shared, member]);
  await count("admin deletes shared event", admin, remove, shared, 1);
  await count("teammate sees shared event", member, read, shared, 1);
  await count("teammate edit denied", member, edit, shared, 0);
  await count("teammate delete denied", member, remove, shared, 0);
  await hidden("outsider shared zero rows", outsider, shared);
  await count("personal owner reads", creator, read, personal, 1);
  await count("personal owner edits", creator, edit, personal, 1);
  await count("personal owner deletes", creator, remove, personal, 1);
  await hidden("admin personal zero rows", admin, personal);
  await hidden("teammate personal zero rows", member, personal);
  await hidden("outsider personal zero rows", outsider, personal);
  await rejected(
    "0017 team move denied",
    admin,
    "update calendar_events set team_id=$2 where id=$1",
    [shared, other.id],
    /team_id is immutable|permission denied for table calendar_events/
  );

  await query(creator, "select leave_team()");
  const [membership] = await query(creator, "select is_team_member($1) as active", [team.id]);
  assert.equal(membership.active, false);
  await hidden("departed shared zero rows", creator, shared);
  await rejected("departed personal edit denied", creator, edit, [personal]);
  await count("departed personal delete denied", creator, remove, personal, 0);
  await check("departed unfiltered delete affects zero rows", async () => {
    // No WHERE or RETURNING, so the SELECT policy cannot hide a weak DELETE policy.
    await query(creator, "delete from calendar_events");
    const { rows } = await client.query(
      "select visibility from calendar_events where id in ($1,$2) order by visibility",
      [shared, personal]
    );
    assert.deepEqual(rows.map((r) => r.visibility), ["personal", "team"]);
  });
  console.log("Calendar failures:", failures);
  if (failures) process.exitCode = 1;
} finally {
  await client.query("rollback");
  await client.end();
}
