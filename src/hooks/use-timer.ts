import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo } from "react";
import type { DbLiveState } from "@/lib/live-status";
import { MAX_FOCUS_SECONDS } from "@/lib/session-lifecycle";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import {
  INITIAL_TIMER_STATE,
  computeTimerSnapshot,
  createStartEvent,
  replayTimerEvents,
  type TimerEvent,
} from "@/lib/timer-machine";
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

  const eventsQuery = useQuery({
    queryKey: ["session-events", userId, teamId],
    enabled,
    queryFn: async () => {
      const since = new Date(Date.now() - 12 * 3600 * 1000).toISOString();
      const { data, error } = await getSupabase()
        .from("session_events")
        .select("*")
        .eq("user_id", userId!)
        .eq("team_id", teamId!)
        .gte("occurred_at", since)
        .order("occurred_at", { ascending: true })
        .order("seq", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const myState = useMemo(() => {
    const rows = eventsQuery.data ?? [];
    const bySession = new Map<string, TimerEvent[]>();
    for (const r of rows) {
      if (!bySession.has(r.session_id)) bySession.set(r.session_id, []);
      bySession.get(r.session_id)!.push({
        sessionId: r.session_id,
        eventType: r.event_type,
        subject: r.subject,
        activityId: r.activity_id,
        occurredAtMs: new Date(r.occurred_at).getTime(),
        seq: r.seq,
      });
    }

    let mine = INITIAL_TIMER_STATE;
    for (const evs of bySession.values()) {
      const replayed = replayTimerEvents(evs);
      if (replayed.status !== "idle") mine = replayed;
    }
    return mine;
  }, [eventsQuery.data]);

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
    void drainWidgetPendingStops(async (item) => {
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
  }, [enabled, qc, teamId, userId, writeLiveStatus]);

  useEffect(() => {
    if (!enabled || !userId || !teamId) return;
    void syncWidgetState(myState, ["Focus", "DBMS", "OS"], 0, { userId, teamId });
  }, [enabled, myState, teamId, userId]);

  const appendEvent = async (ev: TimerEvent) => {
    if (!userId || !teamId) throw new Error("Team and user required");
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
    const inserted = data[0];
    qc.setQueryData<typeof eventsQuery.data>(["session-events", userId, teamId], (prev) =>
      prev ? [...prev, inserted] : [inserted]
    );
    return inserted;
  };

  const startTimer = useMutation({
    mutationFn: async (input: { subject: string; activityId: string | null }) => {
      if (!userId) throw new Error("Not signed in");
      const ev = createStartEvent({
        userId,
        subject: input.subject,
        activityId: input.activityId,
        nowMs: Date.now(),
      });
      await appendEvent(ev);
      await writeLiveStatus("studying", ev.activityId, ev.subject, new Date(ev.occurredAtMs).toISOString());
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["session-events", userId, teamId] });
      void qc.invalidateQueries({ queryKey: ["live-status", teamId] });
    },
  });

  const transitionTimer = useMutation({
    mutationFn: async (eventType: "break" | "resume") => {
      if (!myState.sessionId) throw new Error("No active session");
      const nowMs = Date.now();
      await appendEvent({
        sessionId: myState.sessionId,
        eventType,
        subject: myState.subject,
        activityId: myState.activityId,
        occurredAtMs: nowMs,
        seq: myState.nextSeq,
      });
      await writeLiveStatus(
        eventType === "break" ? "break" : "studying",
        myState.activityId,
        myState.subject,
        new Date(nowMs).toISOString()
      );
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["session-events", userId, teamId] });
      void qc.invalidateQueries({ queryKey: ["live-status", teamId] });
    },
  });

  const stopTimer = useMutation({
    mutationFn: async (): Promise<SessionSummary> => {
      if (!userId || !teamId || !myState.sessionId) throw new Error("No active session");
      const nowMs = Date.now();
      const snap = computeTimerSnapshot(myState, nowMs);
      const cappedFocus = Math.min(MAX_FOCUS_SECONDS, Math.max(1, snap.focusSeconds));

      // Idempotent upsert on deterministic session ID prevents duplicate rows on double-tap/retry
      const { data, error } = await getSupabase()
        .from("study_sessions")
        .upsert(
          {
            id: myState.sessionId,
            user_id: userId,
            team_id: teamId,
            activity_id: myState.activityId,
            subject: myState.subject,
            started_at: new Date(myState.startedAtMs).toISOString(),
            ended_at: new Date(nowMs).toISOString(),
            focus_seconds: cappedFocus,
            break_seconds: snap.breakSeconds,
            break_count: myState.breakCount,
          },
          { onConflict: "id", ignoreDuplicates: true }
        )
        .select("*");
      if (error) throw error;
      if (!data || data.length === 0) {
        // Already saved by concurrent stop; still return summary cleanly
      }

      await appendEvent({
        sessionId: myState.sessionId,
        eventType: "stop",
        subject: myState.subject,
        activityId: myState.activityId,
        occurredAtMs: nowMs,
        seq: myState.nextSeq,
      });
      await writeLiveStatus("idle", null, null, new Date(nowMs).toISOString());

      return {
        subject: myState.subject,
        focusSeconds: cappedFocus,
        breakSeconds: snap.breakSeconds,
        breakCount: myState.breakCount,
      };
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["session-events", userId, teamId] });
      void qc.invalidateQueries({ queryKey: ["live-status", teamId] });
      void qc.invalidateQueries({ queryKey: ["study-sessions", userId] });
    },
  });

  return {
    state: myState,
    isLoading: eventsQuery.isLoading,
    startTimer: startTimer.mutateAsync,
    breakTimer: () => transitionTimer.mutateAsync("break"),
    resumeTimer: () => transitionTimer.mutateAsync("resume"),
    stopTimer: stopTimer.mutateAsync,
    isStopping: stopTimer.isPending,
  };
}
