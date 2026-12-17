import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";

export interface SendEmailResult {
  sent: boolean;
  reason?: string;
}

export async function sendAppEmail(input: { invite_id: string }): Promise<SendEmailResult> {
  if (!isSupabaseConfigured()) return { sent: false, reason: "Supabase not configured" };

  const { data, error } = await getSupabase().functions.invoke("send-email", {
    body: { invite_id: input.invite_id },
  });
  if (error) {
    let reason = error.message || "mail service unavailable";
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === "function") {
      try {
        const payload = (await ctx.json()) as { error?: string };
        if (payload?.error) reason = payload.error;
      } catch {
        // keep default reason
      }
    }
    return { sent: false, reason };
  }
  if (data && typeof data === "object" && "error" in data && data.error) {
    return { sent: false, reason: String((data as { error: unknown }).error) };
  }
  return { sent: true };
}
