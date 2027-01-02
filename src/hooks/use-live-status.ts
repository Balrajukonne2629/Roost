import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { LiveStatusRow } from "@/lib/live-status";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";

// Home and Timer can overlap while the previous channel is unsubscribing.
let liveSubscription = 0;

export function useLiveStatus(teamId: string | undefined) {
  const qc = useQueryClient();
  const enabled = isSupabaseConfigured() && Boolean(teamId);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [subscribedTeam, setSubscribedTeam] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["live-status", teamId],
    enabled,
    // Stay current while Realtime connects or is unavailable. React Query pauses
    // polling in hidden tabs and offline, and stops when the subscription is live.
    refetchInterval: subscribedTeam === teamId ? false : 4000,
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("live_status")
        .select("*")
        .eq("team_id", teamId!);
      if (error) throw error;
      return (data ?? []) as LiveStatusRow[];
    },
  });

  useEffect(() => {
    if (!enabled || !teamId) return;
    let disposed = false;
    const channel = getSupabase()
      .channel(`live-status-${teamId}-${++liveSubscription}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "live_status",
          filter: `team_id=eq.${teamId}`,
        },
        (payload) => {
          if (disposed) return;
          qc.setQueryData<LiveStatusRow[]>(["live-status", teamId], (prev = []) => {
            if (payload.eventType === "DELETE") {
              const oldId = (payload.old as { user_id?: string } | null)?.user_id;
              return oldId ? prev.filter((r) => r.user_id !== oldId) : prev;
            }
            const nextRow = payload.new as LiveStatusRow;
            if (nextRow.team_id !== teamId) return prev;
            const idx = prev.findIndex((r) => r.user_id === nextRow.user_id);
            if (idx === -1) return [...prev, nextRow];
            const copy = [...prev];
            copy[idx] = nextRow;
            return copy;
          });
        }
      )
      .subscribe(status => {
        if (disposed) return;
        const connected = status === "SUBSCRIBED";
        setSubscribedTeam(connected ? teamId : null);
        if (connected) void qc.invalidateQueries({ queryKey: ["live-status", teamId] });
      });

    return () => {
      disposed = true;
      setSubscribedTeam(null);
      void getSupabase().removeChannel(channel);
    };
  }, [enabled, qc, teamId]);

  useEffect(() => {
    const hasRows = (query.data?.length ?? 0) > 0;
    if (!hasRows) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [query.data?.length]);

  return {
    rows: query.data ?? [],
    nowMs,
    isLoading: query.isLoading,
    error: query.error,
  };
}
