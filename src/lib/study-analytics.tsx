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

export interface StudyAnalytics {
  today: WindowStats;
  yesterday: WindowStats;
  last7days: WindowStats;
  thisMonth: WindowStats;
  loading: boolean;
  error: string | null;
  /** Manually re-fetch all windows */
  refresh: () => void;
}

// ─── Raw DB row (only what we select) ────────────────────────────────────────

interface SessionRow {
  focus_seconds: number;
  started_at: string;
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
function compute(rows: SessionRow[]): WindowStats {
  if (rows.length === 0) return emptyWindow();

  let total = 0;
  let longest = 0;
  const byActivity = new Map<string | null, ActivityStat>();

  for (const r of rows) {
    const fs = r.focus_seconds ?? 0;
    total += fs;
    if (fs > longest) longest = fs;

    const key = r.activity_id ?? null;
    const name = r.study_activities?.name ?? "Untagged";
    const existing = byActivity.get(key);
    if (existing) {
      existing.totalFocusSeconds += fs;
      existing.sessionCount += 1;
    } else {
      byActivity.set(key, {
        activityId: key,
        name,
        totalFocusSeconds: fs,
        sessionCount: 1,
      });
    }
  }

  const breakdown = Array.from(byActivity.values()).sort(
    (a, b) => b.totalFocusSeconds - a.totalFocusSeconds
  );

  return {
    totalFocusSeconds: total,
    sessionCount: rows.length,
    avgSessionSeconds: Math.round(total / rows.length),
    longestSessionSeconds: longest,
    activityBreakdown: breakdown,
  };
}

/** ISO string for midnight at the start of a UTC day offset from today */
function dayBoundary(offsetDays: number): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString();
}

/** Start of the current UTC month */
function monthStart(): string {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString();
}

// ─── Hook ────────────────────────────────────────────────────────────────────

const EMPTY_ANALYTICS: StudyAnalytics = {
  today: emptyWindow(),
  yesterday: emptyWindow(),
  last7days: emptyWindow(),
  thisMonth: emptyWindow(),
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
  const refresh = useCallback(() => setTick((t) => t + 1), []);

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

    // Single broad query: fetch all sessions in this month (covers today,
    // yesterday, and last-7-days as subsets). A second query fetches
    // yesterday-only sessions that might fall outside the month window
    // (edge case: first day of month). We keep it simple: fetch from
    // max(monthBegin, sevenDaysAgo) and a separate yesterday slice.
    //
    // ponytail: O(sessions_in_month) scan — fine at this scale.

    const earliestNeeded = monthBegin < sevenDaysAgo ? monthBegin : sevenDaysAgo;
    // Also yesterday if before earliestNeeded (new month edge case)
    const fetchFrom = earliestNeeded < yesterdayStart ? earliestNeeded : yesterdayStart;

    (async () => {
      const { data, error } = await supabase
        .from("study_sessions")
        .select(
          "focus_seconds, started_at, activity_id, study_activities(name)"
        )
        .eq("user_id", user.id)
        .gte("started_at", fetchFrom)
        .order("started_at", { ascending: true });

      if (ctrl.signal.aborted) return;

      if (error) {
        setState((prev) => ({ ...prev, loading: false, error: error.message }));
        return;
      }

      const rows = (data ?? []) as unknown as SessionRow[];

      // Partition into windows
      const todayRows: SessionRow[] = [];
      const yesterdayRows: SessionRow[] = [];
      const last7Rows: SessionRow[] = [];
      const monthRows: SessionRow[] = [];

      for (const r of rows) {
        const at = r.started_at;
        if (at >= monthBegin) monthRows.push(r);
        if (at >= sevenDaysAgo) last7Rows.push(r);
        if (at >= yesterdayStart && at < todayStart) yesterdayRows.push(r);
        if (at >= todayStart) todayRows.push(r);
      }

      setState({
        today: compute(todayRows),
        yesterday: compute(yesterdayRows),
        last7days: compute(last7Rows),
        thisMonth: compute(monthRows),
        loading: false,
        error: null,
      });
    })();

    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, tick]);

  return { ...state, refresh };
}
