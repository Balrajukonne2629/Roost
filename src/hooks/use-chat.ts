import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { flattenChronologicalPages, flattenPages, getNextCursor } from "@/lib/pagination";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";

const MESSAGES_PAGE_SIZE = 100;
const ANNOUNCEMENTS_PAGE_SIZE = 20;

export function useChat(teamId: string | undefined, userId: string | undefined) {
  const qc = useQueryClient();
  const enabled = isSupabaseConfigured() && Boolean(teamId) && Boolean(userId);

  const messagesQuery = useInfiniteQuery({
    queryKey: ["chat-messages", teamId],
    enabled,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      let q = getSupabase()
        .from("chat_messages")
        .select("*")
        .eq("team_id", teamId!)
        .order("created_at", { ascending: false })
        .limit(MESSAGES_PAGE_SIZE);
      if (pageParam) q = q.lt("created_at", pageParam);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
    getNextPageParam: (lastPage) =>
      getNextCursor(lastPage, MESSAGES_PAGE_SIZE, (r) => r.created_at),
  });

  const announcementsQuery = useInfiniteQuery({
    queryKey: ["announcements", teamId],
    enabled,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      let q = getSupabase()
        .from("announcements")
        .select("*")
        .eq("team_id", teamId!)
        .order("created_at", { ascending: false })
        .limit(ANNOUNCEMENTS_PAGE_SIZE);
      if (pageParam) q = q.lt("created_at", pageParam);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
    getNextPageParam: (lastPage) =>
      getNextCursor(lastPage, ANNOUNCEMENTS_PAGE_SIZE, (r) => r.created_at),
  });

  useEffect(() => {
    if (!enabled || !teamId) return;
    const channel = getSupabase()
      .channel(`chat-${teamId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "chat_messages", filter: `team_id=eq.${teamId}` },
        () => void qc.invalidateQueries({ queryKey: ["chat-messages", teamId] })
      )
      .subscribe();
    return () => {
      void getSupabase().removeChannel(channel);
    };
  }, [enabled, qc, teamId]);

  const sendMessage = useMutation({
    mutationFn: async (body: string) => {
      if (!teamId || !userId) throw new Error("Team and user required");
      const { data, error } = await getSupabase()
        .from("chat_messages")
        .insert({ team_id: teamId, user_id: userId, body: body.trim() })
        .select("*");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Message insert affected 0 rows");
      return data[0];
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["chat-messages", teamId] }),
  });

  const togglePin = useMutation({
    mutationFn: async ({ id, isPinned }: { id: string; isPinned: boolean }) => {
      const { data, error } = await getSupabase()
        .from("chat_messages")
        .update({ is_pinned: !isPinned })
        .eq("id", id)
        .select("*");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Pin update affected 0 rows");
      return data[0];
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["chat-messages", teamId] }),
  });

  const createAnnouncement = useMutation({
    mutationFn: async (input: { title: string; body: string }) => {
      if (!teamId || !userId) throw new Error("Team and user required");
      const { data, error } = await getSupabase()
        .from("announcements")
        .insert({
          team_id: teamId,
          author_id: userId,
          title: input.title.trim(),
          body: input.body.trim(),
        })
        .select("*");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Announcement insert affected 0 rows");
      return data[0];
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["announcements", teamId] }),
  });

  return {
    messages: flattenChronologicalPages(messagesQuery.data?.pages),
    hasOlderMessages: messagesQuery.hasNextPage,
    isFetchingOlderMessages: messagesQuery.isFetchingNextPage,
    loadOlderMessages: () => messagesQuery.fetchNextPage(),
    announcements: flattenPages(announcementsQuery.data?.pages),
    hasMoreAnnouncements: announcementsQuery.hasNextPage,
    isFetchingMoreAnnouncements: announcementsQuery.isFetchingNextPage,
    loadMoreAnnouncements: () => announcementsQuery.fetchNextPage(),
    sendMessage: sendMessage.mutateAsync,
    togglePin: togglePin.mutateAsync,
    createAnnouncement: createAnnouncement.mutateAsync,
  };
}
