import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { renderTeamInviteTemplate } from "../../templates/render.ts";
import {
  buildCorsHeaders,
  extractClientIp,
  handleSendEmailPolicy,
  type InviteContext,
} from "./policy.ts";
import { createSmtpProvider } from "./provider.ts";

function envInt(name: string, fallback: number): number {
  const v = Number(Deno.env.get(name));
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : fallback;
}

Deno.serve(async (req) => {
  const corsHeaders = buildCorsHeaders(
    req.headers.get("Origin"),
    Deno.env.get("ALLOWED_ORIGINS")
  );

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const mailEnabled = (Deno.env.get("MAIL_ENABLED") ?? "true").toLowerCase() !== "false";
    if (!mailEnabled) {
      return new Response(
        JSON.stringify({ code: "MAIL_DISABLED", error: "Email delivery is disabled" }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const emailUser = Deno.env.get("EMAIL_USER");
    const emailPass = Deno.env.get("EMAIL_PASS");

    if (!supabaseUrl || !anonKey || !serviceKey || !emailUser || !emailPass) {
      console.error("[send-email] missing required server configuration");
      return new Response(JSON.stringify({ error: "Email delivery unavailable" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: authErr,
    } = await userClient.auth.getUser();
    if (authErr || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return new Response(JSON.stringify({ code: "BAD_REQUEST", error: "Invalid request" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceKey);
    const provider = createSmtpProvider(emailUser, emailPass);
    const appOrigin = Deno.env.get("APP_PUBLIC_URL")?.replace(/\/+$/, "");
    const [inviteHtmlTpl, inviteTxtTpl] = await Promise.all([
      Deno.readTextFile(new URL("../../templates/team-invite.html", import.meta.url)),
      Deno.readTextFile(new URL("../../templates/team-invite.txt", import.meta.url)),
    ]);

    const result = await handleSendEmailPolicy(
      {
        mailEnabled,
        limits: {
          global: envInt("MAIL_GLOBAL_DAILY", 100),
          user: envInt("MAIL_USER_DAILY", 20),
          team: envInt("MAIL_TEAM_DAILY", 20),
          recipient: envInt("MAIL_RECIPIENT_DAILY", 2),
          ip: envInt("MAIL_IP_DAILY", 30),
        },
        async getInviteContext(inviteId: string): Promise<InviteContext | null> {
          const { data: inv, error: invErr } = await adminClient
            .from("invites")
            .select("id, team_id, email, status, expires_at, invited_by")
            .eq("id", inviteId)
            .maybeSingle();
          if (invErr) throw invErr;
          if (!inv) return null;

          const [{ data: team, error: teamErr }, { data: inviter, error: profErr }] =
            await Promise.all([
              adminClient
                .from("teams")
                .select("name, deleted_at")
                .eq("id", inv.team_id)
                .maybeSingle(),
              adminClient
                .from("profiles")
                .select("full_name, email")
                .eq("id", inv.invited_by)
                .maybeSingle(),
            ]);
          if (teamErr) throw teamErr;
          if (profErr) throw profErr;
          if (!team) return null;

          const inviterName =
            inviter?.full_name?.trim() ||
            inviter?.email?.split("@")[0]?.trim() ||
            "A teammate";

          return {
            id: inv.id,
            team_id: inv.team_id,
            email: inv.email,
            status: inv.status,
            expires_at: inv.expires_at,
            invited_by: inv.invited_by,
            team_name: team.name,
            team_deleted_at: team.deleted_at,
            inviter_name: inviterName,
          };
        },
        async isTeamAdmin(teamId, userId) {
          const { data, error } = await adminClient
            .from("team_members")
            .select("role")
            .eq("team_id", teamId)
            .eq("user_id", userId)
            .maybeSingle();
          if (error) throw error;
          return data?.role === "admin";
        },
        async hasRecentInvite(teamId, emailLower, sinceIso) {
          const { data, error } = await adminClient
            .from("email_logs")
            .select("id")
            .eq("team_id", teamId)
            .eq("template", "team_invite")
            .eq("status", "sent")
            .ilike("recipient_email", emailLower)
            .gte("created_at", sinceIso)
            .limit(1);
          if (error) throw error;
          return Boolean(data && data.length > 0);
        },
        async consumeQuota(scope, key, limit) {
          const { data, error } = await adminClient.rpc("consume_mail_quota", {
            p_scope: scope,
            p_key: key,
            p_limit: limit,
          });
          if (error) throw error;
          return data === true;
        },
        async getGlobalCount() {
          const today = new Date().toISOString().slice(0, 10);
          const { data } = await adminClient
            .from("mail_quota")
            .select("count")
            .eq("scope", "global")
            .eq("key", "all")
            .eq("day", today)
            .maybeSingle();
          return data?.count ?? 0;
        },
        async createEmailLog(entry) {
          const { data, error } = await adminClient
            .from("email_logs")
            .insert(entry)
            .select("id")
            .single();
          if (error || !data) throw error ?? new Error("Failed to insert email_logs");
          return data.id;
        },
        async markEmailLogFailed(logId, errorMsg) {
          const { error } = await adminClient
            .from("email_logs")
            .update({ status: "failed", error: errorMsg })
            .eq("id", logId);
          if (error) throw error;
        },
        provider,
        renderInvite(vars) {
          return renderTeamInviteTemplate(inviteHtmlTpl, inviteTxtTpl, {
            ...vars,
            ...(appOrigin
              ? { logoUrl: `${appOrigin}/roost-logo-2x.png`, appUrl: appOrigin }
              : {}),
          });
        },
      },
      {
        userId: user.id,
        clientIp: extractClientIp(req.headers),
        body,
      }
    );

    return new Response(JSON.stringify(result.body), {
      status: result.status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("[send-email] unhandled error", err);
    return new Response(JSON.stringify({ error: "Unexpected error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
