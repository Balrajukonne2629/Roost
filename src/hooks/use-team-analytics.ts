import { useQuery } from "@tanstack/react-query";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";

export function useTeamAnalytics(teamId: string | undefined, timeZone: string) {
  const enabled = isSupabaseConfigured() && Boolean(teamId);

  const summaryQuery = useQuery({
    queryKey: ["team-analytics", teamId, timeZone],
    enabled,
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("get_team_analytics_summary", {
        p_team_id: teamId!,
        p_tz: timeZone,
      });
      if (error) throw error;
      return data;
    },
  });

  const feedQuery = useQuery({
    queryKey: ["team-feed", teamId],
    enabled,
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("get_team_activity_feed", {
        p_team_id: teamId!,
        p_limit: 20,
      });
      if (error) throw error;
      return data ?? [];
    },
  });

  return {
    summary: summaryQuery.data ?? null,
    feed: feedQuery.data ?? [],
    isLoading: summaryQuery.isLoading || feedQuery.isLoading,
    error: summaryQuery.error || feedQuery.error,
  };
}
