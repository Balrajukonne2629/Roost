import { refreshDailyWidgets } from "@/lib/widget-bridge";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Database } from "@/lib/database.types";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";

export type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];
export type ProfileUpdate = Database["public"]["Tables"]["profiles"]["Update"];

export function detectBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function useProfile(userId: string | undefined) {
  const queryClient = useQueryClient();
  const configured = isSupabaseConfigured();

  const query = useQuery({
    queryKey: ["profile", userId],
    enabled: configured && Boolean(userId),
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("profiles")
        .select("*")
        .eq("id", userId!)
        .single();
      if (error) throw error;
      return data;
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (patch: ProfileUpdate) => {
      if (!userId) throw new Error("Not signed in");
      const { data, error } = await getSupabase()
        .from("profiles")
        .update(patch)
        .eq("id", userId)
        .select("*");
      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error("Profile update did not affect any row");
      }
      return data[0];
    },
    onSuccess: (updated, patch) => {
      if (patch.timezone !== undefined) refreshDailyWidgets();
      queryClient.setQueryData(["profile", userId], updated);
    },
  });

  return {
    profile: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error,
    updateProfile: updateMutation.mutateAsync,
    isUpdating: updateMutation.isPending,
  };
}
