export interface MailProvider {
  send(
    to: string,
    subject: string,
    body: string,
    html?: string
  ): Promise<{ ok: boolean; error?: string }>;
}

export interface InviteContext {
  id: string;
  team_id: string;
  email: string;
  status: string;
  expires_at: string;
  invited_by: string;
  team_name: string;
  team_deleted_at: string | null;
  inviter_name: string;
}

export interface PolicyDeps {
  mailEnabled: boolean;
  limits: {
    global: number;
    user: number;
    team: number;
    recipient: number;
    ip: number;
  };
  getInviteContext(inviteId: string): Promise<InviteContext | null>;
  isTeamAdmin(teamId: string, userId: string): Promise<boolean>;
  hasRecentInvite(teamId: string, emailLower: string, sinceIso: string): Promise<boolean>;
  consumeQuota(scope: string, key: string, limit: number): Promise<boolean>;
  getGlobalCount(): Promise<number>;
  createEmailLog(entry: {
    team_id: string;
    user_id: string | null;
    recipient_email: string;
    template: "team_invite";
    subject: string;
    status: "sent";
    error: null;
  }): Promise<string>;
  markEmailLogFailed(logId: string, error: string): Promise<void>;
  provider: MailProvider;
  renderInvite(vars: {
    teamName: string;
    inviterName: string;
  }): { subject: string; html: string; text: string };
  warn?: (msg: string) => void;
  logError?: (msg: string, err?: unknown) => void;
}

export interface PolicyResult {
  status: number;
  body: { ok?: boolean; error?: string; code?: string };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const NATIVE_APP_ORIGINS = [
  "capacitor://localhost",
  "http://localhost",
  "https://localhost",
  "tauri://localhost",
  "http://tauri.localhost",
  "https://tauri.localhost",
];

export function buildCorsHeaders(
  requestOrigin: string | null,
  allowedOriginsEnv?: string
): Record<string, string> {
  const allowed = new Set(NATIVE_APP_ORIGINS);
  if (allowedOriginsEnv) {
    for (const raw of allowedOriginsEnv.split(",")) {
      const trimmed = raw.trim().replace(/\/+$/, "");
      if (trimmed) allowed.add(trimmed);
    }
  }
  const base: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
  if (requestOrigin && allowed.has(requestOrigin)) {
    base["Access-Control-Allow-Origin"] = requestOrigin;
  }
  return base;
}

/**
 * Uses only platform-set client IP headers (Cloudflare `cf-connecting-ip` on Supabase Edge,
 * or proxy-set `x-real-ip`). Never trusts client-spoofable `x-forwarded-for`.
 */
export function extractClientIp(headers: Headers): string {
  return (
    headers.get("cf-connecting-ip")?.trim() ||
    headers.get("x-real-ip")?.trim() ||
    "unknown"
  );
}

export async function handleSendEmailPolicy(
  deps: PolicyDeps,
  ctx: { userId: string; clientIp: string; body: unknown }
): Promise<PolicyResult> {
  const logErr = deps.logError ?? ((msg: string, err?: unknown) => console.error(msg, err));

  // 1. Kill switch beats every other check
  if (!deps.mailEnabled) {
    return {
      status: 503,
      body: { code: "MAIL_DISABLED", error: "Email delivery is disabled" },
    };
  }

  // 2. Strict request shape: { invite_id } only
  if (!ctx.body || typeof ctx.body !== "object" || Array.isArray(ctx.body)) {
    return { status: 400, body: { code: "BAD_REQUEST", error: "Invalid request" } };
  }
  const keys = Object.keys(ctx.body as Record<string, unknown>);
  if (keys.length !== 1 || keys[0] !== "invite_id") {
    return { status: 400, body: { code: "BAD_REQUEST", error: "Invalid request" } };
  }
  const inviteId = (ctx.body as { invite_id?: unknown }).invite_id;
  if (typeof inviteId !== "string" || !UUID_RE.test(inviteId)) {
    return { status: 400, body: { code: "BAD_REQUEST", error: "Invalid request" } };
  }

  // 3. Load invite, team, and inviter from DB (never trust client-supplied email/team/names)
  let invite: InviteContext | null;
  try {
    invite = await deps.getInviteContext(inviteId);
  } catch (err) {
    logErr("[send-email] invite lookup failed", err);
    return { status: 500, body: { code: "INTERNAL_ERROR", error: "Unable to process request" } };
  }

  if (
    !invite ||
    invite.status !== "pending" ||
    invite.team_deleted_at !== null ||
    new Date(invite.expires_at).getTime() <= Date.now()
  ) {
    return {
      status: 404,
      body: { code: "INVITE_NOT_FOUND", error: "Invite not found or expired" },
    };
  }

  // 4. Caller must be admin of the invite's team
  let isAdmin = false;
  try {
    isAdmin = await deps.isTeamAdmin(invite.team_id, ctx.userId);
  } catch (err) {
    logErr("[send-email] admin check failed", err);
    return { status: 500, body: { code: "INTERNAL_ERROR", error: "Unable to process request" } };
  }
  if (!isAdmin) {
    return { status: 403, body: { code: "FORBIDDEN", error: "Forbidden" } };
  }

  const emailLower = invite.email.trim().toLowerCase();

  // 5. 24h dedupe per team + recipient against email_logs
  const sinceIso = new Date(Date.now() - 24 * 3_600_000).toISOString();
  let duplicate = false;
  try {
    duplicate = await deps.hasRecentInvite(invite.team_id, emailLower, sinceIso);
  } catch (err) {
    logErr("[send-email] dedupe check failed", err);
    return { status: 500, body: { code: "INTERNAL_ERROR", error: "Unable to process request" } };
  }
  if (duplicate) {
    return {
      status: 409,
      body: { code: "DEDUPE_24H", error: "Invite email already sent to this address within 24h" },
    };
  }

  // 6. Atomic rate limits across all 5 scopes (fail closed on error)
  const scopes: Array<[string, string, number]> = [
    ["global", "all", deps.limits.global],
    ["user", ctx.userId, deps.limits.user],
    ["team", invite.team_id, deps.limits.team],
    ["recipient", emailLower, deps.limits.recipient],
    ["ip", ctx.clientIp, deps.limits.ip],
  ];

  for (const [scope, key, limit] of scopes) {
    let allowed = false;
    try {
      allowed = await deps.consumeQuota(scope, key, limit);
    } catch (err) {
      logErr(`[send-email] quota error (${scope})`, err);
      return {
        status: 503,
        body: { code: "QUOTA_ERROR", error: "Email delivery temporarily unavailable" },
      };
    }
    if (!allowed) {
      return {
        status: 429,
        body: { code: "RATE_LIMITED", error: "Daily email limit reached" },
      };
    }
  }

  // 7. Warn if global usage >= 70%
  try {
    const globalCount = await deps.getGlobalCount();
    if (deps.limits.global > 0 && globalCount / deps.limits.global >= 0.7) {
      (deps.warn ?? console.warn)(
        `[mail_quota] Global mail usage at ${globalCount}/${deps.limits.global} (>=70%)`
      );
    }
  } catch {
    // non-fatal warning lookup
  }

  // 8. Render server-side template with escaped DB values
  const rendered = deps.renderInvite({
    teamName: invite.team_name,
    inviterName: invite.inviter_name,
  });

  // 9. Fail-closed audit log BEFORE send: if log insert fails, block the send
  let logId: string;
  try {
    logId = await deps.createEmailLog({
      team_id: invite.team_id,
      user_id: null,
      recipient_email: emailLower,
      template: "team_invite",
      subject: rendered.subject,
      status: "sent",
      error: null,
    });
  } catch (err) {
    logErr("[send-email] email_logs insert failed; blocking send", err);
    return {
      status: 500,
      body: { code: "LOG_ERROR", error: "Email delivery unavailable" },
    };
  }

  // 10. Send via provider adapter (no retries, no quota refund)
  const res = await deps.provider.send(emailLower, rendered.subject, rendered.text, rendered.html);
  if (!res.ok) {
    logErr("[send-email] provider send failed", res.error);
    try {
      await deps.markEmailLogFailed(logId, res.error ?? "Provider send failed");
    } catch (err) {
      logErr("[send-email] failed to update email_logs status", err);
    }
    return {
      status: 502,
      body: { code: "PROVIDER_ERROR", error: "Email delivery failed" },
    };
  }

  return { status: 200, body: { ok: true } };
}
