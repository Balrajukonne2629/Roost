import { useQuery } from "@tanstack/react-query";
import { resolveMemberDisplay, type MemberDisplay } from "@/lib/avatar";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";

export interface TeamProfileRow {
  id: string;
  full_name: string;
  email: string;
  avatar_path: string | null;
  avatar_url: string | null;
}

const SIGNED_TTL_SEC = 3600;
const REFRESH_SKEW_MS = 60_000;
const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

export function getCachedSignedUrl(path: string, nowMs = Date.now()): string | null {
  const hit = signedUrlCache.get(path);
  if (!hit || nowMs >= hit.expiresAt - REFRESH_SKEW_MS) return null;
  return hit.url;
}

export function clearSignedUrlCache() {
  signedUrlCache.clear();
}

export async function getSignedAvatarUrls(paths: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const missing: string[] = [];
  const now = Date.now();

  for (const p of paths) {
    const cached = getCachedSignedUrl(p, now);
    if (cached) result.set(p, cached);
    else missing.push(p);
  }

  if (missing.length > 0 && isSupabaseConfigured()) {
    const { data } = await getSupabase()
      .storage.from("avatars")
      .createSignedUrls(missing, SIGNED_TTL_SEC);
    for (const item of data ?? []) {
      if (item.path && item.signedUrl) {
        signedUrlCache.set(item.path, {
          url: item.signedUrl,
          expiresAt: now + SIGNED_TTL_SEC * 1000,
        });
        result.set(item.path, item.signedUrl);
      }
    }
  }
  return result;
}

export function useTeamProfiles(teamId: string | undefined, viewerUserId?: string) {
  const enabled = isSupabaseConfigured() && Boolean(teamId);

  const query = useQuery({
    queryKey: ["team-profiles", teamId, viewerUserId],
    enabled,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const supabase = getSupabase();
      const { data: members, error: mErr } = await supabase
        .from("team_members")
        .select("user_id")
        .eq("team_id", teamId!);
      if (mErr) throw mErr;

      const ids = (members ?? []).map((m) => m.user_id);
      if (ids.length === 0) return { byId: new Map<string, TeamProfileRow>(), signed: new Map<string, string>() };

      const { data: profiles, error: pErr } = await supabase
        .from("profiles")
        .select("id, full_name, email, avatar_path, avatar_url")
        .in("id", ids);
      if (pErr) throw pErr;

      const rows = (profiles ?? []) as TeamProfileRow[];
      const paths = [...new Set(rows.map((p) => p.avatar_path).filter((p): p is string => Boolean(p)))];
      const signed = await getSignedAvatarUrls(paths);

      return {
        byId: new Map(rows.map((p) => [p.id, p])),
        signed,
      };
    },
  });

  function getMember(userId: string): MemberDisplay {
    const profile = query.data?.byId.get(userId);
    const signedUrl = profile?.avatar_path ? query.data?.signed.get(profile.avatar_path) ?? null : null;
    return resolveMemberDisplay(profile, signedUrl);
  }

  return {
    profilesById: query.data?.byId ?? new Map<string, TeamProfileRow>(),
    isLoading: query.isLoading,
    getMember,
  };
}
