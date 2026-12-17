import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { flattenPages, getNextCursor } from "@/lib/pagination";
import {
  generateDeterministicSessionId,
  validateManualSessionInput,
} from "@/lib/session-lifecycle";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";

const SESSIONS_PAGE_SIZE = 30;

export function useSessions(userId: string | undefined, teamId: string | undefined) {
  const qc = useQueryClient();
  const enabled = isSupabaseConfigured() && Boolean(userId);

  const query = useInfiniteQuery({
    queryKey: ["study-sessions", userId],
    enabled,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      let q = getSupabase()
        .from("study_sessions")
        .select("*")
        .eq("user_id", userId!)
        .order("started_at", { ascending: false })
        .limit(SESSIONS_PAGE_SIZE);
      if (pageParam) q = q.lt("started_at", pageParam);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
    getNextPageParam: (lastPage) =>
      getNextCursor(lastPage, SESSIONS_PAGE_SIZE, (r) => r.started_at),
  });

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
    onSuccess: () => qc.invalidateQueries({ queryKey: ["study-sessions", userId] }),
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
    onSuccess: () => qc.invalidateQueries({ queryKey: ["study-sessions", userId] }),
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
    onSuccess: () => qc.invalidateQueries({ queryKey: ["study-sessions", userId] }),
  });

  return {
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
