import { describe, expect, it, vi } from "vitest";
import {
  buildCorsHeaders,
  extractClientIp,
  handleSendEmailPolicy,
  type InviteContext,
  type PolicyDeps,
} from "../../../supabase/functions/send-email/policy";

const INVITE_ID = "11111111-1111-4111-8111-111111111111";

function makeInvite(overrides: Partial<InviteContext> = {}): InviteContext {
  return {
    id: INVITE_ID,
    team_id: "team-1",
    email: "peer@roost-test.local",
    status: "pending",
    expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    invited_by: "user-1",
    team_name: "CS 101",
    team_deleted_at: null,
    inviter_name: "Alice",
    ...overrides,
  };
}

function makeHarness(overrides: Partial<PolicyDeps> = {}) {
  const counts = new Map<string, number>();
  const logs: Array<{
    id: string;
    team_id: string;
    recipient_email: string;
    template: string;
    status: string;
    error: string | null;
  }> = [];
  const sent: Array<{ to: string; subject: string; text: string; html?: string }> = [];

  const deps: PolicyDeps = {
    mailEnabled: true,
    limits: { global: 100, user: 20, team: 30, recipient: 2, ip: 30 },
    getInviteContext: async () => makeInvite(),
    isTeamAdmin: async () => true,
    hasRecentInvite: async () => false,
    consumeQuota: async (scope, key, limit) => {
      const k = `${scope}:${key}`;
      const cur = counts.get(k) ?? 0;
      if (cur >= limit) return false;
      counts.set(k, cur + 1);
      return true;
    },
    getGlobalCount: async () => counts.get("global:all") ?? 0,
    createEmailLog: async (entry) => {
      const id = `log-${logs.length + 1}`;
      logs.push({ id, ...entry });
      return id;
    },
    markEmailLogFailed: async (logId, err) => {
      const row = logs.find((l) => l.id === logId);
      if (row) {
        row.status = "failed";
        row.error = err;
      }
    },
    provider: {
      send: async (to, subject, text, html) => {
        sent.push({ to, subject, text, html });
        return { ok: true };
      },
    },
    renderInvite: ({ teamName, inviterName }) => ({
      subject: `You're invited to join ${teamName} on Roost`,
      text: `${inviterName} invited you to ${teamName}`,
      html: `<p>${inviterName} invited you to ${teamName}</p>`,
    }),
    ...overrides,
  };

  return { deps, sent, logs, counts };
}

describe("send-email policy (mock transport, 0 real sends)", () => {
  it("rejects any request body other than { invite_id } UUID", async () => {
    const { deps, sent } = makeHarness();

    const forged = await handleSendEmailPolicy(deps, {
      userId: "user-1",
      clientIp: "10.0.0.1",
      body: { invite_id: INVITE_ID, recipientEmail: "victim@evil.com" },
    });
    expect(forged.status).toBe(400);

    const badId = await handleSendEmailPolicy(deps, {
      userId: "user-1",
      clientIp: "10.0.0.1",
      body: { invite_id: "not-a-uuid" },
    });
    expect(badId.status).toBe(400);
    expect(sent).toHaveLength(0);
  });

  it("25 parallel invite requests from one user: exactly 20 pass", async () => {
    let idx = 0;
    const { deps, sent } = makeHarness({
      getInviteContext: async () => makeInvite({ email: `peer${idx++}@roost-test.local` }),
    });
    const results = await Promise.all(
      Array.from({ length: 25 }, () =>
        handleSendEmailPolicy(deps, {
          userId: "user-1",
          clientIp: "10.0.0.1",
          body: { invite_id: INVITE_ID },
        })
      )
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(20);
    expect(results.filter((r) => r.status === 429)).toHaveLength(5);
    expect(sent).toHaveLength(20);
  });

  it("global cap blocks all users once hit", async () => {
    let idx = 0;
    const { deps, sent } = makeHarness({
      limits: { global: 2, user: 20, team: 20, recipient: 2, ip: 30 },
      getInviteContext: async () =>
        makeInvite({ team_id: `t${idx}`, email: `u${idx++}@roost-test.local` }),
    });
    const r1 = await handleSendEmailPolicy(deps, {
      userId: "u1",
      clientIp: "1.1.1.1",
      body: { invite_id: INVITE_ID },
    });
    const r2 = await handleSendEmailPolicy(deps, {
      userId: "u2",
      clientIp: "2.2.2.2",
      body: { invite_id: INVITE_ID },
    });
    const r3 = await handleSendEmailPolicy(deps, {
      userId: "u3",
      clientIp: "3.3.3.3",
      body: { invite_id: INVITE_ID },
    });
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
    expect(sent).toHaveLength(2);
  });

  it("recipient cap rejects 3rd mail to the same address in a day", async () => {
    let idx = 0;
    const { deps, sent } = makeHarness({
      getInviteContext: async () =>
        makeInvite({ team_id: `t${idx++}`, email: "Target@Roost-Test.Local" }),
    });
    for (let i = 0; i < 2; i++) {
      const ok = await handleSendEmailPolicy(deps, {
        userId: `u${i}`,
        clientIp: `1.1.1.${i}`,
        body: { invite_id: INVITE_ID },
      });
      expect(ok.status).toBe(200);
    }
    const third = await handleSendEmailPolicy(deps, {
      userId: "u9",
      clientIp: "9.9.9.9",
      body: { invite_id: INVITE_ID },
    });
    expect(third.status).toBe(429);
    expect(sent).toHaveLength(2);
  });

  it("24h dedupe blocks repeat invite to same team + recipient", async () => {
    const { deps, sent } = makeHarness({ hasRecentInvite: async () => true });
    const res = await handleSendEmailPolicy(deps, {
      userId: "u1",
      clientIp: "1.1.1.1",
      body: { invite_id: INVITE_ID },
    });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("DEDUPE_24H");
    expect(sent).toHaveLength(0);
  });

  it("blocks send (fail closed) when email_logs insert fails", async () => {
    const { deps, sent } = makeHarness({
      createEmailLog: async () => {
        throw new Error("constraint violation");
      },
      logError: vi.fn(),
    });
    const res = await handleSendEmailPolicy(deps, {
      userId: "u1",
      clientIp: "1.1.1.1",
      body: { invite_id: INVITE_ID },
    });
    expect(res.status).toBe(500);
    expect(res.body.code).toBe("LOG_ERROR");
    expect(sent).toHaveLength(0);
  });

  it("kill switch (MAIL_ENABLED=false) beats everything", async () => {
    const { deps, sent } = makeHarness({ mailEnabled: false });
    const res = await handleSendEmailPolicy(deps, {
      userId: "u1",
      clientIp: "1.1.1.1",
      body: { invite_id: INVITE_ID },
    });
    expect(res.status).toBe(503);
    expect(res.body.code).toBe("MAIL_DISABLED");
    expect(sent).toHaveLength(0);
  });

  it("non-admin and expired/deleted invites are rejected", async () => {
    const { deps: nonAdminDeps } = makeHarness({ isTeamAdmin: async () => false });
    const r403 = await handleSendEmailPolicy(nonAdminDeps, {
      userId: "u2",
      clientIp: "1.1.1.1",
      body: { invite_id: INVITE_ID },
    });
    expect(r403.status).toBe(403);

    const { deps: expiredDeps } = makeHarness({
      getInviteContext: async () =>
        makeInvite({ expires_at: new Date(Date.now() - 1000).toISOString() }),
    });
    const r404 = await handleSendEmailPolicy(expiredDeps, {
      userId: "u1",
      clientIp: "1.1.1.1",
      body: { invite_id: INVITE_ID },
    });
    expect(r404.status).toBe(404);
  });

  it("CORS allowlist and platform IP extraction behave safely", () => {
    const allowed = buildCorsHeaders("https://app.roost.study", "https://app.roost.study");
    expect(allowed["Access-Control-Allow-Origin"]).toBe("https://app.roost.study");

    const native = buildCorsHeaders("capacitor://localhost");
    expect(native["Access-Control-Allow-Origin"]).toBe("capacitor://localhost");

    const evil = buildCorsHeaders("https://evil.example", "https://app.roost.study");
    expect(evil["Access-Control-Allow-Origin"]).toBeUndefined();

    const headers = new Headers({
      "x-forwarded-for": "1.2.3.4",
      "cf-connecting-ip": "198.51.100.42",
    });
    expect(extractClientIp(headers)).toBe("198.51.100.42");
    expect(extractClientIp(new Headers({ "x-forwarded-for": "1.2.3.4" }))).toBe("unknown");
  });
});
