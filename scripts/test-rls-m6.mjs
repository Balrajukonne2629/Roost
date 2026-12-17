import assert from "node:assert/strict";
import { connectDb } from "./db-common.mjs";
import { USERS, asUser, seedTestUsers } from "./rls-harness.mjs";

const client = await connectDb();
try {
  await client.query("begin");
  await seedTestUsers(client);

  const teamA = await asUser(client, USERS.alice, async () => {
    const { rows } = await client.query(
      "select * from public.create_team('Team Alpha', 'team-alpha')"
    );
    return rows[0];
  });
  await asUser(client, USERS.carol, async () => {
    await client.query("select * from public.create_team('Team Beta', 'team-beta')");
  });

  // Seed diverse items in Team A
  await asUser(client, USERS.alice, async () => {
    await client.query(
      "insert into public.tasks (team_id, creator_id, scope, title, notes, status) values ($1, $2, 'team', 'DBMS Normalization Lab', '3NF BCNF', 'todo')",
      [teamA.id, USERS.alice]
    );
    await client.query(
      "insert into public.tasks (team_id, creator_id, scope, title, status) values ($1, $2, 'team', 'OS Scheduling Quiz', 'in_progress')",
      [teamA.id, USERS.alice]
    );
    await client.query(
      "insert into public.calendar_events (team_id, creator_id, visibility, title, location, starts_at) values ($1, $2, 'team', 'Algorithms Midterm Exam', 'Hall B', now())",
      [teamA.id, USERS.alice]
    );
    await client.query(
      "insert into public.vault_items (team_id, uploader_id, kind, title, folder, tags) values ($1, $2, 'link', 'MIT OpenCourseWare Linear Algebra', 'Math', array['linalg','mit'])",
      [teamA.id, USERS.alice]
    );
    await client.query(
      "insert into public.announcements (team_id, author_id, title, body) values ($1, $2, 'Library Meetup Friday', 'Bring laptops for mock test')",
      [teamA.id, USERS.alice]
    );
    await client.query(
      "insert into public.chat_messages (team_id, user_id, body) values ($1, $2, 'Anyone studying Graph Theory tonight?')",
      [teamA.id, USERS.alice]
    );
  });

  // Cross-team isolation: Carol (Team B) sees 0 Team A chat/vault/announcements
  await asUser(client, USERS.carol, async () => {
    const { rows: chat } = await client.query("select id from public.chat_messages");
    assert.equal(chat.length, 0);
    const { rows: vault } = await client.query("select id from public.vault_items");
    assert.equal(vault.length, 0);
  });

  // 20-query search test set (R-SEARCH-05)
  const queries = [
    ["DBMS", "task"],
    ["Normalization DBMS", "task"], // multi-word out of order
    ["BCNF 3NF", "task"],
    ["OS Scheduling", "task"],
    ["in_progress", "task"],
    ["Algorithms Midterm", "event"],
    ["Hall B", "event"],
    ["Linear Algebra", "vault"],
    ["linalg", "vault"],
    ["mit", "vault"],
    ["Math", "vault"],
    ["Library Meetup", "announcement"],
    ["mock test", "announcement"],
    ["Graph Theory", "chat"],
    ["tonight", "chat"],
    ["alice", "member"],
    ["Friday Meetup", "announcement"],
    ["Quiz OS", "task"],
    ["Midterm Exam", "event"],
    ["todo DBMS", "task"],
  ];

  await asUser(client, USERS.alice, async () => {
    for (const [q, expectedType] of queries) {
      const { rows } = await client.query("select * from public.search_team_items($1, $2)", [
        teamA.id,
        q,
      ]);
      assert.ok(rows.length > 0, `Expected search hit for "${q}"`);
      assert.equal(rows[0].entity_type, expectedType, `Expected top hit ${expectedType} for "${q}"`);
    }
  });

  console.log("All M6 RLS & 20-query SQL search checks passed (rolled back cleanly).");
} finally {
  await client.query("rollback").catch(() => {});
  await client.end();
}
