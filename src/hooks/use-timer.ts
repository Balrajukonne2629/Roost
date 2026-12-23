import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef } from "react";
import type { DbLiveState } from "@/lib/live-status";
import { MAX_FOCUS_SECONDS } from "@/lib/session-lifecycle";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import { breakDeadline, createStartEvent, replayTimerEvents, type TimerEvent } from "@/lib/timer-machine";
import { serializeTimer, summaryAt, writeTimerEvent } from "@/lib/timer-events";
import { drainWidgetPendingStops, syncWidgetState } from "@/lib/widget-bridge";

export interface SessionSummary {
  subject: string;
  focusSeconds: number;
  breakSeconds: number;
  breakCount: number;
}

export function useTimer(userId: string | undefined, teamId: string | undefined) {
  const qc = useQueryClient();
  const enabled = isSupabaseConfigured() && Boolean(userId) && Boolean(teamId);

  const key = ["session-events", userId, teamId];
  const load = async (): Promise<TimerEvent[]> => {
    const scoped = () =>
      getSupabase().from("session_events").select("*").eq("user_id", userId!).eq("team_id", teamId!);
    const { data: start, error } = await scoped()
      .eq("seq", 0)
      .eq("event_type", "start")
      .order("occurred_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    if (!start) return [];
    const events: TimerEvent[] = [];
    // Keyset pagination avoids truncating long histories at the PostgREST row limit.
    let after = -1;
    while (true) {
      const { data, error } = await scoped()
        .eq("session_id", start.session_id)
        .gt("seq", after)
        .order("seq")
        .limit(500);
      if (error) throw error;
      for (const row of data) {
        events.push({
          sessionId: row.session_id,
          eventType: row.event_type,
          subject: row.subject,
          activityId: row.activity_id,
          occurredAtMs: Date.parse(row.occurred_at),
          seq: row.seq,
        });
        after = row.seq;
      }
      if (data.length < 500) return events;
    }
  };

  const eventsQuery = useQuery({ queryKey: key, enabled, queryFn: load, staleTime: 0 });
  const myState = useMemo(() => replayTimerEvents(eventsQuery.data ?? []), [eventsQuery.data]);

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

  // Heartbeat every 120s only while a session is running + final write on background/close
  useEffect(() => {
    if (!enabled || myState.status === "idle") return;
    const dbState: DbLiveState = myState.status === "break" ? "break" : "studying";
    const sendHeartbeat = () => {
      void writeLiveStatus(
        dbState,
        myState.activityId,
        myState.subject || null,
        new Date(myState.startedAtMs).toISOString()
      );
    };

    const id = window.setInterval(sendHeartbeat, 120_000);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") sendHeartbeat();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", sendHeartbeat);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", sendHeartbeat);
    };
  }, [enabled, myState.activityId, myState.startedAtMs, myState.status, myState.subject, writeLiveStatus]);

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
    if (!enabled || !userId || !teamId || !eventsQuery.isSuccess || Date.now() >= breakDeadline(myState))
      return;
    void syncWidgetState(myState, ["Focus", "DBMS", "OS"], 0, { userId, teamId });
  }, [enabled, eventsQuery.isSuccess, myState, teamId, userId]);

  const appendEvent = async (ev: TimerEvent) => {
    if (!userId || !teamId) throw new Error("Team and user required");
    if (ev.eventType === "start") {
      const { data, error } = await getSupabase().rpc("start_session", {
        p_team_id: teamId,
        p_subject: ev.subject,
        p_activity_id: ev.activityId,
        p_session_id: ev.sessionId,
      });
      if (error) throw new Error(error.message || "Could not start timer");
      if (!data || data.session_id !== ev.sessionId || data.user_id !== userId || data.team_id !== teamId) {
        throw new Error("Could not confirm timer start");
      }
      ev.occurredAtMs = Date.parse(data.started_at);
      return;
    }
    const { data, error } = await getSupabase()
      .from("session_events")
      .insert({
        session_id: ev.sessionId,
        user_id: userId,
        team_id: teamId,
        event_type: ev.eventType,
        subject: ev.subject,
        activity_id: ev.activityId,
        occurred_at: new Date(ev.occurredAtMs).toISOString(),
        seq: ev.seq,
      })
      .select("*");
    if (error) throw error;
    if (!data || data.length === 0) throw new Error("Session event insert affected 0 rows");
  };

  const change = useMutation({
    mutationFn: (action: Parameters<typeof writeTimerEvent>[1]) =>
      serializeTimer(key.join(":"), async () => {
        if (!userId || !teamId) throw new Error("Team and user required");
        const result = await writeTimerEvent({ load, append: appendEvent }, action, myState.sessionId);
        if (!result) return;
        const { state, event, events } = result;
        const timestamp = new Date(event.occurredAtMs).toISOString();
        await qc.cancelQueries({ queryKey: key });
        qc.setQueryData(key, events);
        if (event.eventType !== "stop") {
          await writeLiveStatus(
            event.eventType === "break" ? "break" : "studying",
            event.activityId,
            event.subject,
            timestamp
          );
          return;
        }
        const summary = summaryAt(state, event.occurredAtMs);
        const { error } = await getSupabase()
          .from("study_sessions")
          .upsert(
            {
              id: event.sessionId,
              user_id: userId,
              team_id: teamId,
              activity_id: state.activityId,
              subject: summary.subject,
              started_at: new Date(state.startedAtMs).toISOString(),
              ended_at: timestamp,
              focus_seconds: summary.focusSeconds,
              break_seconds: summary.breakSeconds,
              break_count: summary.breakCount,
            },
            { onConflict: "id", ignoreDuplicates: true }
          );
        if (error) throw error;
        await writeLiveStatus("idle", null, null, timestamp);
        void qc.invalidateQueries({ queryKey: ["study-sessions", userId] });
        return summary;
      }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: key });
      void qc.invalidateQueries({ queryKey: ["live-status", teamId] });
    },
  });

  const deadline = breakDeadline(myState);
  const expiring = useRef(false);
  const mutate = change.mutateAsync;
  useEffect(() => {
    if (!enabled) return;
    const check = () => {
      if (Date.now() < deadline || expiring.current) return;
      expiring.current = true;
      void mutate("expire")
        .catch((err) => console.error("Break timeout failed", err))
        .finally(() => {
          expiring.current = false;
        });
    };
    const foreground = () => {
      if (document.visibilityState === "visible") {
        void qc.invalidateQueries({ queryKey: ["session-events", userId, teamId] });
        check();
      }
    };
    check();
    const interval = Number.isFinite(deadline) ? window.setInterval(check, 1000) : undefined;
    document.addEventListener("visibilitychange", foreground);
    window.addEventListener("pageshow", foreground);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", foreground);
      window.removeEventListener("pageshow", foreground);
    };
  }, [deadline, enabled, mutate, qc, teamId, userId]);

  return {
    state: myState,
    isLoading: eventsQuery.isLoading,
    startTimer: (input: { subject: string; activityId: string | null }) =>
      mutate(createStartEvent({ ...input, userId: userId!, nowMs: Date.now() })),
    breakTimer: () => mutate("break"),
    resumeTimer: () => mutate("resume"),
    stopTimer: () => mutate("stop"),
    isStopping: change.isPending,
  };
}
