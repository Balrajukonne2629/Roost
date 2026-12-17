import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";

export function useGoals(userId: string | undefined, teamId: string | undefined) {
  const qc = useQueryClient();
  const enabled = isSupabaseConfigured() && Boolean(userId);

  const personalQuery = useQuery({
    queryKey: ["goals", userId],
    enabled,
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("goals")
        .select("*")
        .eq("user_id", userId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const teamGoalQuery = useQuery({
    queryKey: ["team-goal", teamId],
    enabled: isSupabaseConfigured() && Boolean(teamId),
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("team_goals")
        .select("*")
        .eq("team_id", teamId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const createGoal = useMutation({
    mutationFn: async (input: {
      kind: "weekly_hours" | "monthly_hours" | "activity_hours";
      activityId: string | null;
      targetHours: number;
      startsOn: string;
      endsOn: string;
    }) => {
      if (!userId || !teamId) throw new Error("Team and user required");
      const { data, error } = await getSupabase()
        .from("goals")
        .insert({
          user_id: userId,
          team_id: teamId,
          kind: input.kind,
          activity_id: input.activityId,
          target_hours: input.targetHours,
          starts_on: input.startsOn,
          ends_on: input.endsOn,
        })
        .select("*");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Goal insert affected 0 rows");
      return data[0];
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["goals", userId] }),
  });

  const toggleArchiveGoal = useMutation({
    mutationFn: async ({ id, archive }: { id: string; archive: boolean }) => {
      const { data, error } = await getSupabase()
        .from("goals")
        .update({ archived_at: archive ? new Date().toISOString() : null })
        .eq("id", id)
        .select("*");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Goal update affected 0 rows");
      return data[0];
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["goals", userId] }),
  });

  const setTeamGoal = useMutation({
    mutationFn: async (weeklyTargetHours: number) => {
      if (!teamId || !userId) throw new Error("Team and user required");
      const { data, error } = await getSupabase()
        .from("team_goals")
        .upsert(
          { team_id: teamId, weekly_target_hours: weeklyTargetHours, updated_by: userId },
          { onConflict: "team_id" }
        )
        .select("*");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Team goal upsert affected 0 rows");
      return data[0];
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["team-goal", teamId] }),
  });

  return {
    goals: personalQuery.data ?? [],
    teamGoal: teamGoalQuery.data ?? null,
    isLoading: personalQuery.isLoading,
    createGoal: createGoal.mutateAsync,
    toggleArchiveGoal: toggleArchiveGoal.mutateAsync,
    setTeamGoal: setTeamGoal.mutateAsync,
  };
}
