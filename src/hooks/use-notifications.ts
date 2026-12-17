import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { flattenPages, getNextCursor } from "@/lib/pagination";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";

const NOTIFICATIONS_PAGE_SIZE = 50;

export function useNotifications(userId: string | undefined) {
  const qc = useQueryClient();
  const enabled = isSupabaseConfigured() && Boolean(userId);

  const listQuery = useInfiniteQuery({
    queryKey: ["notifications", userId],
    enabled,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      let q = getSupabase()
        .from("notifications")
        .select("*")
        .eq("user_id", userId!)
        .order("created_at", { ascending: false })
        .limit(NOTIFICATIONS_PAGE_SIZE);
      if (pageParam) q = q.lt("created_at", pageParam);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
    getNextPageParam: (lastPage) =>
      getNextCursor(lastPage, NOTIFICATIONS_PAGE_SIZE, (r) => r.created_at),
  });

  const prefsQuery = useQuery({
    queryKey: ["notification-prefs", userId],
    enabled,
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("notification_preferences")
        .select("*")
        .eq("user_id", userId!);
      if (error) throw error;
      return data ?? [];
    },
  });

  const markRead = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await getSupabase()
        .from("notifications")
        .update({ read_at: new Date().toISOString() })
        .eq("id", id)
        .select("id");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Notification update affected 0 rows");
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications", userId] }),
  });

  const setPref = useMutation({
    mutationFn: async ({ type, enabled: next }: { type: string; enabled: boolean }) => {
      if (!userId) throw new Error("Not signed in");
      const { data, error } = await getSupabase()
        .from("notification_preferences")
        .upsert({ user_id: userId, type, enabled: next }, { onConflict: "user_id,type" })
        .select("*");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Preference upsert affected 0 rows");
      return data[0];
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notification-prefs", userId] }),
  });

  const notifications = flattenPages(listQuery.data?.pages);
  const unreadCount = notifications.filter((n) => !n.read_at).length;

  return {
    notifications,
    unreadCount,
    hasMore: listQuery.hasNextPage,
    isFetchingMore: listQuery.isFetchingNextPage,
    loadMore: () => listQuery.fetchNextPage(),
    preferences: prefsQuery.data ?? [],
    markRead: markRead.mutateAsync,
    setPreference: setPref.mutateAsync,
  };
}
