import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef } from "react";
import type { ActiveSession } from "@/lib/database.types";
import type { DbLiveState } from "@/lib/live-status";
import { MAX_FOCUS_SECONDS, generateDeterministicSessionId } from "@/lib/session-lifecycle";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import { breakDeadline } from "@/lib/timer-machine";
import { changeTimer, readTimer, savedSummary, timerDeadline, timerState, type TimerCommand } from "@/lib/server-timer";
import { drainWidgetPendingStops, syncWidgetState } from "@/lib/widget-bridge";

export type SessionSummary = Awaited<ReturnType<typeof savedSummary>>;

export function useTimer(userId: string | undefined, teamId: string | undefined) {
  const qc = useQueryClient();
  const enabled = isSupabaseConfigured() && Boolean(userId);
  // Active sessions are global per user. A selection change must never reset this key.
  const key = useMemo(() => ["active-session", userId] as const, [userId]);
  const timer = useQuery({
    queryKey: key,
    enabled,
    networkMode: "always",
    retry: false,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
    refetchInterval: query => query.state.data ? 120_000 : false,
    queryFn: async () => {
      const previous = qc.getQueryData<ActiveSession | null>(key);
      const active = await readTimer(getSupabase(), userId!, previous?.session_id);
      if (previous && previous.session_id !== active?.session_id) {
        void qc.invalidateQueries({ queryKey: ["study-sessions", userId] });
        void qc.invalidateQueries({ queryKey: ["live-status", previous.team_id] });
      }
      return active;
    },
  });
  const active = timer.data;
  const myState = useMemo(() => timerState(active), [active]);
  const deadline = timerDeadline(myState);
  const refresh = timer.refetch;

  useEffect(() => {
    if (!enabled) return;
    const reload = () => void refresh({ cancelRefetch: false });
    window.addEventListener("focus", reload);
    window.addEventListener("pageshow", reload);
    return () => {
      window.removeEventListener("focus", reload);
      window.removeEventListener("pageshow", reload);
    };
  }, [enabled, refresh]);

  useEffect(() => {
    if (!enabled || !Number.isFinite(deadline)) return;
    // If the device clock is ahead, wait before asking the server again.
    const delay = deadline - Date.now();
    const timeout = window.setTimeout(() => void refresh(), delay > 0 ? delay + 100 : 5_000);
    return () => window.clearTimeout(timeout);
  }, [enabled, deadline, refresh, timer.dataUpdatedAt, timer.errorUpdatedAt]);

  const change = useMutation({
    networkMode: "always",
    retry: false,
    mutationFn: async (command: TimerCommand) => {
      if (!userId) throw new Error("Sign in to use the timer");
      if (!navigator.onLine) throw new Error("You're offline. Reconnect and check the timer before retrying.");
      const row = await changeTimer(getSupabase(), userId, command);
      await qc.cancelQueries({ queryKey: key });
      // An idempotent stop retry may refer to an older session.
      const current = qc.getQueryData<ActiveSession | null>(key);
      if (command.action === "start" || !current || current.session_id === command.observed.session_id) {
        qc.setQueryData(key, row);
      }
      const origin = command.action === "start" ? command.teamId : command.observed.team_id;
      void qc.invalidateQueries({ queryKey: ["live-status", origin] });
      if (!row && command.action !== "start") {
        void qc.invalidateQueries({ queryKey: ["study-sessions", userId] });
        return savedSummary(getSupabase(), command.observed);
      }
    },
    // Reconcile even after an ambiguous network failure or stale device action.
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });

  const pending = useRef(false);
  const send = async (command: TimerCommand) => {
    if (pending.current) return;
    pending.current = true;
    try {
      return await change.mutateAsync(command);
    } finally {
      pending.current = false;
    }
  };
  const transition = async (action: "break" | "resume" | "stop") => {
    if (!active) throw new Error("No active session");
    return send({ action, observed: active });
  };

  // Legacy widget queue only. App actions never write presence or summaries directly.
  const writeLiveStatus = useCallback(
    async (
      state: DbLiveState,
      activityId: string | null,
      activityName: string | null,
      stateSinceIso?: string
    ) => {
      if (!userId || !teamId) return;
      await getSupabase()
        .from("live_status")
        .upsert(
          {
            user_id: userId,
            team_id: teamId,
            state,
            activity_id: activityId,
            activity_name: activityName,
            ...(stateSinceIso ? { state_since: stateSinceIso } : {}),
          },
          { onConflict: "user_id" }
        );
    },
    [teamId, userId]
  );

  useEffect(() => {
    if (!enabled || !userId || !teamId) return;
    const owner = { userId, teamId };
    const drain = () =>
      drainWidgetPendingStops(async (item) => {
        const { error } = await getSupabase()
          .from("study_sessions")
          .upsert(
            {
              id: item.id,
              user_id: userId,
              team_id: teamId,
              subject: item.subject || "Focus",
              started_at: new Date(item.started_at_ms).toISOString(),
              ended_at: new Date(item.ended_at_ms).toISOString(),
              focus_seconds: Math.min(MAX_FOCUS_SECONDS, Math.max(1, item.focus_seconds)),
              break_seconds: Math.max(0, item.break_seconds),
              break_count: Math.max(0, item.break_count),
            },
            { onConflict: "id", ignoreDuplicates: true }
          );
        if (error) throw error;
      }, owner).then((count) => {
        if (count > 0) {
          void writeLiveStatus("idle", null, null, new Date().toISOString());
          void qc.invalidateQueries({ queryKey: ["study-sessions", userId] });
        }
      });
    const foreground = () => {
      if (document.visibilityState === "visible") void drain();
    };
    void drain();
    document.addEventListener("visibilitychange", foreground);
    return () => document.removeEventListener("visibilitychange", foreground);
  }, [enabled, qc, teamId, userId, writeLiveStatus]);

  useEffect(() => {
    if (!enabled || !userId || !teamId || !timer.isSuccess || (active && active.team_id !== teamId) || Date.now() >= breakDeadline(myState))
      return;
    void syncWidgetState(myState, ["Focus", "DBMS", "OS"], 0, { userId, teamId });
  }, [active, enabled, timer.isSuccess, myState, teamId, userId]);

  return {
    state: myState,
    runningTeamId: active?.team_id,
    isLoading: enabled && timer.isPending,
    error: timer.error,
    hasSnapshot: active !== undefined,
    refresh,
    isPending: change.isPending,
    startTimer: async (input: { subject: string; activityId: string | null }) => {
      if (!teamId || !userId) throw new Error("Team and user required");
      return send({
        action: "start", ...input, teamId,
        sessionId: generateDeterministicSessionId(userId, Date.now()),
      });
    },
    breakTimer: () => transition("break"),
    resumeTimer: () => transition("resume"),
    stopTimer: () => transition("stop"),
  };
}
