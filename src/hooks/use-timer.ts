import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { useEffect, useMemo, useRef } from "react";
import type { ActiveSession } from "@/lib/database.types";
import { generateDeterministicSessionId } from "@/lib/session-lifecycle";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import { changeTimer, readTimer, savedSummary, timerDeadline, timerState, type TimerCommand } from "@/lib/server-timer";
import { canOfferPhoneTimer, changeLocalTimer, refreshDailyWidgets, stopWidgetTimer, syncWidgetState, timerStatus, widgetStopped } from "@/lib/widget-bridge";

export type SessionSummary = Awaited<ReturnType<typeof savedSummary>>;

// A route change can mount the next timer before async channel removal finishes.
let timerSubscription = 0;

export function useTimer(userId: string | undefined, teamId: string | undefined) {
  const qc = useQueryClient();
  const enabled = isSupabaseConfigured() && Boolean(userId);
  // Active sessions are global per user. A selection change must never reset this key.
  const key = useMemo(() => ["active-session", userId] as const, [userId]);
  const local = useQuery({
    queryKey: ["timer-status", userId],
    enabled,
    networkMode: "always",
    retry: false,
    queryFn: () => timerStatus(userId!),
    refetchInterval: query => {
      const status = query.state.data;
      return status && !status.conflict && (status.pendingStop || status.pendingStart || status.offline || status.local) ? 3000 : false;
    },
  });
  const status = local.data;
  const refreshLocal = local.refetch;
  const timer = useQuery({
    queryKey: key,
    enabled: enabled && !local.isPending && !status?.offline && !status?.local && !status?.pendingStop,
    networkMode: "always",
    retry: false,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
    refetchInterval: 120_000,
    refetchIntervalInBackground: false,
    queryFn: async () => {
      const previous = qc.getQueryData<ActiveSession | null>(key);
      const active = await readTimer(getSupabase(), userId!, previous?.session_id).catch(async error => {
        // Hide a widget-stopped session locally without treating a failed read as confirmed idle.
        if (previous && await widgetStopped(userId!, previous.session_id) &&
            qc.getQueryData<ActiveSession | null>(key)?.session_id === previous.session_id) {
          qc.setQueryData(key, null);
        }
        throw error;
      });
      // An offline launch can leave the team query failed even after the timer reconnects.
      const membership = ["membership", userId];
      if (qc.getQueryState(membership)?.status === "error") {
        void qc.refetchQueries({ queryKey: membership, exact: true, type: "active" });
      }
      if (previous && previous.session_id !== active?.session_id) {
        refreshDailyWidgets();
        void qc.invalidateQueries({ queryKey: ["study-sessions", userId] });
        void qc.invalidateQueries({ queryKey: ["live-status", previous.team_id] });
      }
      return active;
    },
  });
  // Native snapshots are for offline display only. Never send one back as a fresh server read.
  const active = status?.pendingStop ? null : status?.local || status?.offline ? status.active ?? timer.data : timer.data;
  const phoneOnly = !!teamId && !active && local.isSuccess && canOfferPhoneTimer(timer.error, status);
  const myState = useMemo(() => timerState(active), [active]);
  const deadline = timerDeadline(myState);
  const refresh = timer.refetch;

  useEffect(() => {
    if (!enabled || !userId) return;
    let disposed = false;
    const reload = () => {
      void refreshLocal().then(({ data }) => {
        if (!disposed && data && !data.offline && !data.local && !data.pendingStop) void refresh();
      });
    };
    // Events only invalidate the snapshot. Always read through the owner's RPC.
    const client = getSupabase();
    const channel = client.channel(`active-session-${userId}-${++timerSubscription}`)
      .on("postgres_changes", {
        event: "*", schema: "public", table: "active_sessions", filter: `user_id=eq.${userId}`,
      }, event => {
        // DELETE can be delivered without the server-side filter. user_id is the primary key.
        const row = event.eventType === "DELETE" ? event.old : event.new;
        if (!disposed && row.user_id === userId) reload();
      })
      .subscribe(state => {
        if (!disposed && state === "SUBSCRIBED") reload();
      });
    const resume = Capacitor.isNativePlatform() ? App.addListener("resume", reload) : null;
    const onVisible = () => { if (!document.hidden) reload(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("offline", reload);
    window.addEventListener("online", reload);
    window.addEventListener("focus", reload);
    window.addEventListener("pageshow", reload);
    return () => {
      disposed = true;
      void client.removeChannel(channel);
      void resume?.then(handle => handle.remove());
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("offline", reload);
      window.removeEventListener("online", reload);
      window.removeEventListener("focus", reload);
      window.removeEventListener("pageshow", reload);
    };
  }, [enabled, userId, refresh, refreshLocal]);

  const wasPending = useRef(false);
  useEffect(() => {
    if (!status) return;
    const pending = status.pendingStop || status.pendingStart;
    if (wasPending.current && !pending && !status.offline) {
      void refresh();
      void qc.invalidateQueries({ queryKey: ["study-sessions", userId] });
    }
    wasPending.current = pending || (wasPending.current && status.offline);
  }, [status, qc, refresh, userId]);

  useEffect(() => {
    if (!enabled || status?.local || status?.offline || !Number.isFinite(deadline)) return;
    // If the device clock is ahead, wait before asking the server again.
    const delay = deadline - Date.now();
    const timeout = window.setTimeout(() => void refresh(), delay > 0 ? delay + 100 : 5_000);
    return () => window.clearTimeout(timeout);
  }, [enabled, status?.local, status?.offline, deadline, refresh, timer.dataUpdatedAt, timer.errorUpdatedAt]);

  const change = useMutation({
    networkMode: "always",
    retry: false,
    mutationFn: async (command: TimerCommand) => {
      if (!userId) throw new Error("Sign in to use the timer");
      const device = await timerStatus(userId);
      if (device.pendingStop || device.pendingStart) throw new Error("Wait for the timer to sync.");
      if (command.action === "start" && phoneOnly &&
          (!canOfferPhoneTimer(qc.getQueryState(key)?.error, device) || qc.getQueryData(key))) {
        throw new Error("Timer status changed. Check the timer and retry.");
      }
      if (device.local || ((device.offline || phoneOnly) && command.action === "start")) {
        await changeLocalTimer(userId, command);
        await qc.cancelQueries({ queryKey: key });
        const updated = await refreshLocal();
        if (command.action === "stop") {
          qc.setQueryData(key, null);
          if (!updated.data?.pendingStop) void qc.invalidateQueries({ queryKey: ["study-sessions", userId] });
        }
        return;
      }
      if (device.offline && command.action === "stop" && await stopWidgetTimer(command.observed, true)) {
        await qc.cancelQueries({ queryKey: key });
        qc.setQueryData(key, null);
        await refreshLocal();
        return;
      }
      if (device.offline) throw new Error("You're offline. Reconnect and check the timer before retrying.");
      const row = await changeTimer(getSupabase(), userId, command);
      await qc.cancelQueries({ queryKey: key });
      // An idempotent stop retry may refer to an older session.
      const current = qc.getQueryData<ActiveSession | null>(key);
      if (command.action === "start" || !current || current.session_id === command.observed.session_id) {
        qc.setQueryData(key, row);
      }
      if (command.action === "stop") {
        await stopWidgetTimer(command.observed, false).catch(() => console.warn("Widget stop sync failed"));
      }
      const origin = command.action === "start" ? command.teamId : command.observed.team_id;
      void qc.invalidateQueries({ queryKey: ["live-status", origin] });
      if (!row && command.action !== "start") {
        refreshDailyWidgets();
        void qc.invalidateQueries({ queryKey: ["study-sessions", userId] });
        return savedSummary(getSupabase(), command.observed);
      }
    },
    // Reconcile even after an ambiguous network failure or stale device action.
    onSettled: () => {
      const device = qc.getQueryData<typeof status>(["timer-status", userId]);
      if (device?.offline || device?.local || device?.pendingStop) return;
      return qc.invalidateQueries({ queryKey: key });
    },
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

  useEffect(() => {
    if (!enabled || !userId || !timer.isSuccess || timer.isFetching || status?.offline || status?.local || status?.pendingStop) return;
    // Membership may disappear before the user's timer read completes. Blank disables widget Start.
    if (active === undefined || (!teamId && active !== null)) return;
    void syncWidgetState(active, { userId, teamId: teamId ?? "" }, timer.dataUpdatedAt).then(stopped => {
      if (stopped && active && qc.getQueryData<ActiveSession | null>(key)?.session_id === active.session_id) {
        qc.setQueryData(key, null);
      }
    });
  }, [active, enabled, key, qc, status?.offline, status?.local, status?.pendingStop, timer.isFetching, timer.isSuccess, timer.dataUpdatedAt, teamId, userId]);

  return {
    state: myState,
    runningTeamId: active?.team_id,
    phoneOnly,
    local: status?.local,
    cachedTeamId: status?.offline ? status.teamId : undefined,
    offline: status?.offline,
    pendingStop: status?.pendingStop,
    pendingStart: status?.pendingStart,
    conflict: status?.conflict,
    isLoading: enabled && timer.isPending && !active && !status?.pendingStop && !status?.offline,
    error: timer.error,
    hasSnapshot: active !== undefined,
    refresh,
    isPending: change.isPending,
    startTimer: async (input: { subject: string; activityId: string | null }) => {
      const origin = teamId || (status?.offline && status.teamId);
      if (!origin || !userId) throw new Error("Team and user required");
      return send({
        action: "start", ...input, teamId: origin,
        sessionId: generateDeterministicSessionId(userId, Date.now()),
      });
    },
    breakTimer: () => transition("break"),
    resumeTimer: () => transition("resume"),
    stopTimer: () => transition("stop"),
  };
}
