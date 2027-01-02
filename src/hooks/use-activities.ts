import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cleanActivityDisplayName, normalizeActivityKey } from "@/lib/activity-normalization";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";

export function useActivities(teamId: string | undefined, userId: string | undefined) {
  const qc = useQueryClient();
  const enabled = isSupabaseConfigured() && Boolean(teamId);

  const query = useQuery({
    queryKey: ["activities", teamId],
    enabled,
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("activities")
        .select("*")
        .eq("team_id", teamId!)
        .order("name", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const createOrFind = useMutation({
    mutationFn: async (rawName: string) => {
      if (!teamId || !userId) throw new Error("Team and user required");
      const name = cleanActivityDisplayName(rawName);
      const normalized_key = normalizeActivityKey(rawName);
      if (!name || !normalized_key) throw new Error("Activity name is required");

      const existing = query.data?.find((a) => a.normalized_key === normalized_key);
      if (existing) return existing;

      const { data, error } = await getSupabase()
        .from("activities")
        .insert({ team_id: teamId, user_id: userId, name, normalized_key })
        .select("*");
      if (error?.code === "23505") {
        // Another device may have created the activity since this list was loaded.
        const { data: activity, error: lookupError } = await getSupabase()
          .from("activities")
          .select("*")
          .eq("team_id", teamId)
          .eq("normalized_key", normalized_key)
          .maybeSingle();
        if (lookupError) throw new Error(lookupError.message);
        if (!activity) throw new Error(error.message);
        return activity;
      }
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Activity insert affected 0 rows");
      return data[0];
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["activities", teamId] }),
  });

  const renameActivity = useMutation({
    mutationFn: async ({ id, rawName }: { id: string; rawName: string }) => {
      const name = cleanActivityDisplayName(rawName);
      const normalized_key = normalizeActivityKey(rawName);
      if (!name || !normalized_key) throw new Error("Activity name is required");

      const { data, error } = await getSupabase()
        .from("activities")
        .update({ name, normalized_key })
        .eq("id", id)
        .select("*");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Activity rename affected 0 rows");
      return data[0];
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["activities", teamId] }),
  });

  return {
    activities: query.data ?? [],
    isLoading: query.isLoading,
    createOrFindActivity: createOrFind.mutateAsync,
    renameActivity: renameActivity.mutateAsync,
  };
}
