/**
 * Study analytics hook.
 *
 * Returns pre-computed stats for four windows:
 *   today | yesterday | last7days | thisMonth
 *
 * Each window exposes:
 *   totalFocusSeconds   – sum of focus_seconds
 *   sessionCount        – number of completed sessions
 *   avgSessionSeconds   – mean focus duration (0 when no sessions)
 *   longestSessionSeconds – max focus duration in window
 *   activityBreakdown   – [ { activityId, name, totalFocusSeconds, sessionCount } ]
 *
 * No UI. No charts. Pure data.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { studySessionsRepository } from "@/lib/repositories/study-sessions.repository";
import { computePersonalAnalytics } from "@/lib/analytics-engine";
import { roostWidgetBridge } from "@/lib/services/roost-widget-bridge";
import { getOfflineStudySessions } from "@/lib/offline/offline-sessions-cache";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ActivityStat {
  activityId: string | null;
  name: string;
  totalFocusSeconds: number;
  sessionCount: number;
}

export interface WindowStats {
  totalFocusSeconds: number;
  sessionCount: number;
  avgSessionSeconds: number;
  longestSessionSeconds: number;
  activityBreakdown: ActivityStat[];
}

export interface DailyTrendPoint {
  day: string;          // "Sun", "Mon", ...
  date: string;         // "2026-08-15"
  seconds: number;
  hours: number;
  sessionCount: number;
  isToday: boolean;
}

export interface StudyAnalytics {
  today: WindowStats;
  yesterday: WindowStats;
  last7days: WindowStats;
  thisMonth: WindowStats;
  dailyTrend: DailyTrendPoint[];
  loading: boolean;
  error: string | null;
  /** Manually re-fetch all windows */
  refresh: () => void;
}

// ─── Raw DB row (only what we select) ────────────────────────────────────────

interface SessionRow {
  focus_seconds: number;
  started_at: string;
  subject: string;
  activity_id: string | null;
  // joined from study_activities via FK
  study_activities: { name: string } | null;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function emptyWindow(): WindowStats {
  return {
    totalFocusSeconds: 0,
    sessionCount: 0,
    avgSessionSeconds: 0,
    longestSessionSeconds: 0,
    activityBreakdown: [],
  };
}

/** Compute WindowStats from a flat list of rows */
function compute(rows: SessionRow[], userId: string): WindowStats {
  if (rows.length === 0) return emptyWindow();

  const converted = rows.map((r, i) => ({
    id: `row-${i}`,
    user_id: userId,
    subject: r.study_activities?.name || (r.subject && r.subject !== "—" ? r.subject : "") || "Untagged",
    started_at: r.started_at,
    ended_at: null,
    focus_seconds: r.focus_seconds,
    break_seconds: 0,
    activity_id: r.activity_id,
    study_activities: r.study_activities,
  }));

  const res = computePersonalAnalytics(userId, converted);

  return {
    totalFocusSeconds: res.totalFocusHours * 3600,
    sessionCount: converted.length,
    avgSessionSeconds: res.averageSessionSeconds,
    longestSessionSeconds: res.longestSessionSeconds,
    activityBreakdown: res.activityBreakdown.map((item) => ({
      activityId: null,
      name: item.name,
      totalFocusSeconds: item.totalFocusSeconds,
      sessionCount: item.sessionCount,
    })),
  };
}

/** ISO string for midnight at the start of a local day offset from today */
function dayBoundary(offsetDays: number): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString();
}

/** Start of the current local month */
function monthStart(): string {
  const d = new Date();
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

// ─── Hook ────────────────────────────────────────────────────────────────────

const EMPTY_ANALYTICS: StudyAnalytics = {
  today: emptyWindow(),
  yesterday: emptyWindow(),
  last7days: emptyWindow(),
  thisMonth: emptyWindow(),
  dailyTrend: [],
  loading: false,
  error: null,
  refresh: () => {},
};

export function useStudyAnalytics(): StudyAnalytics {
  const { user } = useAuth();
  const [state, setState] = useState<Omit<StudyAnalytics, "refresh">>({
    ...EMPTY_ANALYTICS,
    loading: !!user,
  });
  // Increment to trigger re-fetch
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => {
    console.log("[STUDY_TIMER_TRACE] Step 10 & 11: History / Analytics refresh triggered");
    setTick((t) => t + 1);
  }, []);

  // Abort previous fetch on unmount / user change
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!user) {
      setState({ ...EMPTY_ANALYTICS, loading: false });
      return;
    }

    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setState((prev) => ({ ...prev, loading: true, error: null }));

    const todayStart = dayBoundary(0);
    const yesterdayStart = dayBoundary(-1);
    const sevenDaysAgo = dayBoundary(-6); // inclusive of today → 7 days
    const monthBegin = monthStart();

    const earliestNeeded = monthBegin < sevenDaysAgo ? monthBegin : sevenDaysAgo;
    const fetchFrom = earliestNeeded < yesterdayStart ? earliestNeeded : yesterdayStart;

    (async () => {
      console.log("[STUDY_TIMER_TRACE] Step 11: Fetching study_sessions analytics from DB...");
      const { data, error } = await supabase
        .from("study_sessions")
        .select(
          "id, focus_seconds, started_at, subject, activity_id, study_activities(name)"
        )
        .eq("user_id", user.id)
        .gte("started_at", fetchFrom)
        .order("started_at", { ascending: true });

      if (ctrl.signal.aborted) return;

      if (error) {
        console.error("[STUDY_TIMER_TRACE] Step 11 ERROR: Analytics query failed!", error);
        setState((prev) => ({ ...prev, loading: false, error: error.message }));
        return;
      }

      // Merge remote DB sessions UNION local offline-cached sessions (dedupe by id)
      const remoteList = (data ?? []) as any[];
      const remoteIds = new Set(remoteList.map((r) => r.id));
      const offlineSessions = getOfflineStudySessions().filter((s) => s.user_id === user.id);

      const mergedRows: SessionRow[] = remoteList.map((r) => ({
        focus_seconds: r.focus_seconds,
        started_at: r.started_at,
        subject: r.subject,
        activity_id: r.activity_id,
        study_activities: r.study_activities,
      }));

      for (const off of offlineSessions) {
        if (!remoteIds.has(off.id) && off.started_at >= fetchFrom) {
          mergedRows.push({
            focus_seconds: off.focus_seconds,
            started_at: off.started_at,
            subject: off.subject,
            activity_id: off.activity_id || null,
            study_activities: null,
          });
        }
      }

      mergedRows.sort((a, b) => a.started_at.localeCompare(b.started_at));
      const rows = mergedRows;

      const todayRows: SessionRow[] = [];
      const yesterdayRows: SessionRow[] = [];
      const last7Rows: SessionRow[] = [];
      const monthRows: SessionRow[] = [];

      const daySecondsMap = new Map<string, { seconds: number; count: number }>();

      for (const r of rows) {
        const at = r.started_at;
        if (at >= monthBegin) monthRows.push(r);
        if (at >= sevenDaysAgo) {
          last7Rows.push(r);
          const d = new Date(at);
          const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
          const current = daySecondsMap.get(dateKey) || { seconds: 0, count: 0 };
          current.seconds += r.focus_seconds || 0;
          current.count += 1;
          daySecondsMap.set(dateKey, current);
        }
        if (at >= yesterdayStart && at < todayStart) yesterdayRows.push(r);
        if (at >= todayStart) todayRows.push(r);
      }

      // Build dailyTrend for 7 days
      const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
      const dailyTrend: DailyTrendPoint[] = [];
      const now = new Date();

      for (let i = 6; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        const dayName = dayNames[d.getDay()];
        const stats = daySecondsMap.get(dateKey) || { seconds: 0, count: 0 };

        dailyTrend.push({
          day: dayName,
          date: dateKey,
          seconds: stats.seconds,
          hours: Math.round((stats.seconds / 3600) * 10) / 10,
          sessionCount: stats.count,
          isToday: i === 0,
        });
      }

      const todayStats = compute(todayRows, user.id);
      console.log("[STUDY_TIMER_TRACE] Step 15: Final UI Analytics state updated", {
        todayRows: todayRows.length,
        todayTotalFocusSeconds: todayStats.totalFocusSeconds,
        todayHours: (todayStats.totalFocusSeconds / 3600).toFixed(2),
      });

      // Synchronize exact pre-computed analytics snapshot with Roost native widgets
      void roostWidgetBridge.syncAnalytics(
        todayStats.totalFocusSeconds,
        todayStats.activityBreakdown,
        0
      );

      // Extract top dynamic recent/frequent subjects for Focus widget chips
      const recentSubjects: string[] = Array.from(
        new Set(
          mergedRows
            .map((r: SessionRow) => (r.study_activities?.name || r.subject || "").trim())
            .filter((s: string) => s && s !== "—" && s !== "Study Session" && s !== "General Study")
        )
      ).slice(0, 4);

      if (recentSubjects.length > 0) {
        void roostWidgetBridge.syncSuggestedSubjects(recentSubjects);
      }

      setState({
        today: todayStats,
        yesterday: compute(yesterdayRows, user.id),
        last7days: compute(last7Rows, user.id),
        thisMonth: compute(monthRows, user.id),
        dailyTrend,
        loading: false,
        error: null,
      });
    })();

    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, tick]);

  // Realtime subscription + repository listener for automatic invalidation & single source of truth
  useEffect(() => {
    if (!user) return;

    const unsubRepo = studySessionsRepository.subscribe(() => {
      console.log("[STUDY_TIMER_TRACE] Step 13 -> Repository subscription fired -> refreshing analytics");
      refresh();
    });

    const channelId = `study-sessions-analytics-${user.id}-${Math.random().toString(36).slice(2, 7)}`;
    const channel = supabase
      .channel(channelId)
      .on("postgres_changes", { event: "*", schema: "public", table: "study_sessions" }, (payload) => {
        console.log("[STUDY_TIMER_TRACE] Step 14: Realtime postgres_changes event received on study_sessions", payload);
        refresh();
      })
      .subscribe();

    return () => {
      unsubRepo();
      void supabase.removeChannel(channel);
    };
  }, [user, refresh]);

  return { ...state, refresh };
}
