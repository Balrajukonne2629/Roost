import assert from "node:assert/strict";
import { connectDb } from "./db-common.mjs";
import { USERS, asUser, expectThrows, seedTestUsers } from "./rls-harness.mjs";

const client = await connectDb();
const { alice: admin, bob: owner, carol: outsider, dave: teammate } = USERS;
const search = "select entity_id from search_team_items($1, $2) where entity_type = 'task'";

async function rows(user, sql, params = []) {
  return (await asUser(client, user, () => client.query(sql, params))).rows;
}

try {
  await client.query("begin");
  await seedTestUsers(client);
  const [team] = await rows(admin, "select * from create_team('Alpha', 'search-alpha')");
  const [other] = await rows(outsider, "select * from create_team('Bravo', 'search-bravo')");
  for (const user of [owner, teammate]) {
    const [request] = await rows(user, "select * from request_to_join_team($1)", [team.join_code]);
    await rows(admin, "select * from review_join_request($1, true)", [request.id]);
  }

  const tasks = await rows(owner, `
    insert into tasks(creator_id, team_id, scope, title, notes) values
      ($1, $2, 'personal', 'privatetitle', 'privatenotemarker'),
      ($1, $2, 'team', 'sharedtitle', 'sharednotemarker')
    returning id, scope`, [owner, team.id]);
  const personal = tasks.find(task => task.scope === "personal").id;
  const shared = tasks.find(task => task.scope === "team").id;

  // Partial words also exercise the ILIKE fallback.
  for (const [term, visible] of [
    ["privatetitle", user => user === owner ? [personal] : []],
    ["privatenotemarker", () => []],
    ["ivatenote", () => []],
    ["sharedtitle", () => [shared]],
    ["sharednotemarker", () => [shared]],
    ["harednote", () => [shared]],
  ]) {
    for (const user of [owner, teammate, admin]) {
      const hits = await rows(user, search, [team.id, term]);
      assert.deepEqual(hits.map(hit => hit.entity_id), visible(user), `${term} for ${user}`);
    }
    await asUser(client, outsider, () => expectThrows(client,
      () => client.query(search, [team.id, term]), `outsider searching ${term}`,
      { code: "P0001", message: "Access denied" }));
    assert.deepEqual(await rows(outsider, search, [other.id, term]), []);
    console.log("PASS task search visibility", term);
  }
} finally {
  await client.query("rollback");
  await client.end();
}
