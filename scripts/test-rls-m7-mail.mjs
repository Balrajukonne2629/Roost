import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { handleSendEmailPolicy } from "../supabase/functions/send-email/policy.ts";
import { renderTeamInviteTemplate } from "../supabase/templates/render.ts";
import { connectDb } from "./db-common.mjs";
import { USERS, asUser, expectThrows, seedTestUsers } from "./rls-harness.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const inviteHtmlTpl = readFileSync(join(root, "supabase/templates/team-invite.html"), "utf8");
const inviteTxtTpl = readFileSync(join(root, "supabase/templates/team-invite.txt"), "utf8");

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
  const reqBob = await asUser(client, USERS.bob, async () => {
    const { rows } = await client.query("select * from public.request_to_join_team($1)", [
      teamA.join_code,
    ]);
    return rows[0];
  });
  await asUser(client, USERS.alice, async () => {
    await client.query("select public.review_join_request($1, true)", [reqBob.id]);
  });

  // Alice (Team A admin) creates a real invite row for an external email
  const inviteRow = await asUser(client, USERS.alice, async () => {
    const { rows } = await client.query(
      "insert into public.invites (team_id, email, invited_by) values ($1, 'newbie@roost-test.local', $2) returning *",
      [teamA.id, USERS.alice]
    );
    return rows[0];
  });

  // Real-DB integration harness for handleSendEmailPolicy with mocked mail transport
  const sent = [];
  let forceLogInsertError = false;

  const deps = {
    mailEnabled: true,
    limits: { global: 100, user: 20, team: 20, recipient: 2, ip: 30 },
    async getInviteContext(inviteId) {
      const { rows } = await client.query(
        `select i.id, i.team_id, i.email, i.status, i.expires_at, i.invited_by,
                t.name as team_name, t.deleted_at as team_deleted_at,
                coalesce(nullif(btrim(p.full_name), ''), split_part(p.email, '@', 1), 'A teammate') as inviter_name
         from public.invites i
         join public.teams t on t.id = i.team_id
         join public.profiles p on p.id = i.invited_by
         where i.id = $1`,
        [inviteId]
      );
      return rows[0] ?? null;
    },
    async isTeamAdmin(teamId, userId) {
      const { rows } = await client.query(
        "select role from public.team_members where team_id = $1 and user_id = $2",
        [teamId, userId]
      );
      return rows[0]?.role === "admin";
    },
    async hasRecentInvite(teamId, emailLower, sinceIso) {
      const { rows } = await client.query(
        `select id from public.email_logs
         where team_id = $1 and template = 'team_invite' and status = 'sent'
           and lower(recipient_email) = $2 and created_at >= $3
         limit 1`,
        [teamId, emailLower, sinceIso]
      );
      return rows.length > 0;
    },
    async consumeQuota(scope, key, limit) {
      const { rows } = await client.query(
        "select public.consume_mail_quota($1, $2, $3) as ok",
        [scope, key, limit]
      );
      return rows[0].ok === true;
    },
    async getGlobalCount() {
      const { rows } = await client.query(
        "select count from public.mail_quota where scope = 'global' and key = 'all' and day = current_date"
      );
      return rows[0]?.count ?? 0;
    },
    async createEmailLog(entry) {
      await client.query("savepoint sp_email_log");
      try {
        if (forceLogInsertError) {
          await client.query(
            "insert into public.email_logs (team_id, recipient_email, template, subject, status) values ($1, $2, 'invalid_template', $3, $4)",
            [entry.team_id, entry.recipient_email, entry.subject, entry.status]
          );
        }
        const { rows } = await client.query(
          `insert into public.email_logs (team_id, user_id, recipient_email, template, subject, status, error)
           values ($1, $2, $3, $4, $5, $6, $7) returning id`,
          [
            entry.team_id,
            entry.user_id,
            entry.recipient_email,
            entry.template,
            entry.subject,
            entry.status,
            entry.error,
          ]
        );
        await client.query("release savepoint sp_email_log");
        return rows[0].id;
      } catch (err) {
        await client.query("rollback to savepoint sp_email_log");
        throw err;
      }
    },
    async markEmailLogFailed(logId, errorMsg) {
      await client.query("update public.email_logs set status = 'failed', error = $2 where id = $1", [
        logId,
        errorMsg,
      ]);
    },
    provider: {
      async send(to, subject, text, html) {
        sent.push({ to, subject, text, html });
        return { ok: true };
      },
    },
    renderInvite: (vars) => renderTeamInviteTemplate(inviteHtmlTpl, inviteTxtTpl, vars),
    logError: () => {},
  };

  // 1. Relay attempt with forged recipient is rejected
  const forged = await handleSendEmailPolicy(deps, {
    userId: USERS.alice,
    clientIp: "198.51.100.1",
    body: { invite_id: inviteRow.id, recipientEmail: "victim@evil.com" },
  });
  assert.equal(forged.status, 400);
  assert.equal(sent.length, 0);

  // 2. Non-admin member (Bob) is rejected
  const nonAdmin = await handleSendEmailPolicy(deps, {
    userId: USERS.bob,
    clientIp: "198.51.100.1",
    body: { invite_id: inviteRow.id },
  });
  assert.equal(nonAdmin.status, 403);
  assert.equal(sent.length, 0);

  // 3. Admin of another team (Carol) is rejected
  const otherTeamAdmin = await handleSendEmailPolicy(deps, {
    userId: USERS.carol,
    clientIp: "198.51.100.1",
    body: { invite_id: inviteRow.id },
  });
  assert.equal(otherTeamAdmin.status, 403);
  assert.equal(sent.length, 0);

  // 4. Failed email_logs insert blocks the send (fail closed)
  forceLogInsertError = true;
  const logFail = await handleSendEmailPolicy(deps, {
    userId: USERS.alice,
    clientIp: "198.51.100.1",
    body: { invite_id: inviteRow.id },
  });
  assert.equal(logFail.status, 500);
  assert.equal(sent.length, 0);
  forceLogInsertError = false;

  // 5. Valid admin send succeeds, writes 'team_invite' to email_logs, and 24h dedupe blocks 2nd send
  const okSend = await handleSendEmailPolicy(deps, {
    userId: USERS.alice,
    clientIp: "198.51.100.1",
    body: { invite_id: inviteRow.id },
  });
  assert.equal(okSend.status, 200);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "newbie@roost-test.local");

  const dedupeBlocked = await handleSendEmailPolicy(deps, {
    userId: USERS.alice,
    clientIp: "198.51.100.1",
    body: { invite_id: inviteRow.id },
  });
  assert.equal(dedupeBlocked.status, 409);
  assert.equal(sent.length, 1);

  // Team A admin can read email_logs; Team B (Carol) cannot; client cannot insert
  await asUser(client, USERS.alice, async () => {
    const { rows } = await client.query("select id from public.email_logs");
    assert.equal(rows.length, 1);
  });
  await asUser(client, USERS.bob, async () => {
    await expectThrows(
      client,
      () =>
        client.query(
          "insert into public.email_logs (recipient_email, template, subject, status) values ('x@y.z', 'team_invite', 'Spoof', 'sent')"
        ),
      "client cannot spoof email_logs insert"
    );
  });
  await asUser(client, USERS.carol, async () => {
    const { rows } = await client.query("select id from public.email_logs");
    assert.equal(rows.length, 0);
  });

  // mail_quota: authenticated users cannot read, write, or execute consume_mail_quota
  await asUser(client, USERS.alice, async () => {
    const { rows: quotaRows } = await client.query("select * from public.mail_quota");
    assert.equal(quotaRows.length, 0, "authenticated user cannot read mail_quota");
    await expectThrows(
      client,
      () => client.query("insert into public.mail_quota (scope, key) values ('global', 'all')"),
      "authenticated user cannot write mail_quota"
    );
    await expectThrows(
      client,
      () => client.query("select public.consume_mail_quota('global', 'all', 100)"),
      "authenticated user cannot execute consume_mail_quota"
    );
  });

  // service_role CAN execute consume_mail_quota atomically (limit=2)
  await client.query("set local role service_role");
  const r1 = await client.query(
    "select public.consume_mail_quota('recipient', 'rls-test@roost-test.local', 2) as ok"
  );
  const r2 = await client.query(
    "select public.consume_mail_quota('recipient', 'rls-test@roost-test.local', 2) as ok"
  );
  const r3 = await client.query(
    "select public.consume_mail_quota('recipient', 'rls-test@roost-test.local', 2) as ok"
  );
  assert.equal(r1.rows[0].ok, true);
  assert.equal(r2.rows[0].ok, true);
  assert.equal(r3.rows[0].ok, false);
  await client.query("reset role");

  console.log("All M7 email_logs, mail_quota & send-email integration checks passed (rolled back cleanly, 0 real sends).");
} finally {
  await client.query("rollback").catch(() => {});
  await client.end();
}
