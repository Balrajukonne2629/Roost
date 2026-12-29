import { refreshDailyWidgets } from "@/lib/widget-bridge";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { flattenPages, collectPages } from "@/lib/pagination";
import {
  generateDeterministicSessionId,
  validateManualSessionInput,
} from "@/lib/session-lifecycle";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";

const SESSIONS_PAGE_SIZE = 30;

// Totals use every page, without fetching notes or subjects.
export function useSessionMetrics(userId: string | undefined) {
  const query = useQuery({
    queryKey: ["study-sessions", userId, "metrics"],
    enabled: isSupabaseConfigured() && Boolean(userId),
    queryFn: () => collectPages(async (from, to) => {
      const { data, error } = await getSupabase().from("study_sessions")
        .select("started_at,focus_seconds,break_seconds,activity_id")
        .eq("user_id", userId!)
        .order("started_at", { ascending: false }).order("id").range(from, to);
      if (error) throw new Error(error.message);
      return data;
    }),
  });
  return { sessions: query.data ?? [], isLoading: query.isLoading, error: query.error };
}

export function useSessions(userId: string | undefined, teamId: string | undefined) {
  const qc = useQueryClient();
  const enabled = isSupabaseConfigured() && Boolean(userId);

  const query = useInfiniteQuery({
    queryKey: ["study-sessions", userId],
    enabled,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await getSupabase()
        .from("study_sessions")
        .select("*")
        .eq("user_id", userId!)
        .order("started_at", { ascending: false })
        .order("id")
        .range(pageParam, pageParam + SESSIONS_PAGE_SIZE - 1);
      if (error) throw error;
      return data ?? [];
    },
    getNextPageParam: (lastPage, _, offset) =>
      lastPage.length < SESSIONS_PAGE_SIZE ? undefined : offset + lastPage.length,
  });

  async function exportHistory() {
    if (!userId) throw new Error("Sign in to export study history");
    return collectPages(async (from, to) => {
      const { data, error } = await getSupabase().from("study_sessions")
        .select("subject,started_at,ended_at,focus_seconds,break_seconds,break_count,notes")
        .eq("user_id", userId)
        .order("started_at", { ascending: false }).order("id").range(from, to);
      if (error) throw new Error(error.message);
      return data;
    });
  }

  const sessionsChanged = () => {
    refreshDailyWidgets();
    return qc.invalidateQueries({ queryKey: ["study-sessions", userId] });
  };

  const createManual = useMutation({
    mutationFn: async (input: {
      subject: string;
      activityId: string | null;
      startedAt: string;
      endedAt: string;
      breakMinutes: number;
      notes: string;
    }) => {
      if (!userId || !teamId) throw new Error("Must be in a team to log a session");
      const check = validateManualSessionInput(
        {
          subject: input.subject,
          started_at: input.startedAt,
          ended_at: input.endedAt,
          break_seconds: Math.max(0, Math.round(input.breakMinutes * 60)),
        },
        Date.now()
      );
      if (!check.valid) throw new Error(check.error);

      const id = generateDeterministicSessionId(userId, input.startedAt);
      const { data, error } = await getSupabase()
        .from("study_sessions")
        .insert({
          id,
          user_id: userId,
          team_id: teamId,
          activity_id: input.activityId,
          subject: input.subject.trim(),
          started_at: new Date(input.startedAt).toISOString(),
          ended_at: new Date(input.endedAt).toISOString(),
          focus_seconds: check.focus_seconds,
          break_seconds: check.break_seconds,
          break_count: 0,
          notes: input.notes.trim() || null,
        })
        .select("*");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Session insert affected 0 rows");
      return data[0];
    },
    onSuccess: sessionsChanged,
  });

  const updateSession = useMutation({
    mutationFn: async (input: {
      id: string;
      subject: string;
      startedAt: string;
      endedAt: string;
      notes: string;
      breakSeconds: number;
    }) => {
      const check = validateManualSessionInput(
        {
          subject: input.subject,
          started_at: input.startedAt,
          ended_at: input.endedAt,
          break_seconds: input.breakSeconds,
        },
        Date.now()
      );
      if (!check.valid) throw new Error(check.error);

      const { data, error } = await getSupabase()
        .from("study_sessions")
        .update({
          subject: input.subject.trim(),
          started_at: new Date(input.startedAt).toISOString(),
          ended_at: new Date(input.endedAt).toISOString(),
          focus_seconds: check.focus_seconds,
          notes: input.notes.trim() || null,
          edited_at: new Date().toISOString(),
        })
        .eq("id", input.id)
        .select("*");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Session update affected 0 rows");
      return data[0];
    },
    onSuccess: sessionsChanged,
  });

  const deleteSession = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await getSupabase()
        .from("study_sessions")
        .delete()
        .eq("id", id)
        .select("id");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Session delete affected 0 rows");
      return data[0];
    },
    onSuccess: sessionsChanged,
  });

  return {
    exportHistory,
    sessions: flattenPages(query.data?.pages),
    isLoading: query.isLoading,
    error: query.error,
    hasMore: query.hasNextPage,
    isFetchingMore: query.isFetchingNextPage,
    loadMore: () => query.fetchNextPage(),
    createManualSession: createManual.mutateAsync,
    updateSession: updateSession.mutateAsync,
    deleteSession: deleteSession.mutateAsync,
  };
}
