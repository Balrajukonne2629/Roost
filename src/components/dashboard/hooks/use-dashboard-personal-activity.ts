import { useMemo, useState, useEffect } from "react";
import { useLiveSessions, statusMeta, type LiveSessionRow, type LiveStatus } from "@/lib/live-sessions";
import { useStudyAnalytics } from "@/lib/study-analytics";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { getMemberSessionMs, normalizeActivityKey, cleanActivityDisplayName, formatHumanHours } from "@/lib/analytics-engine";

export interface RecentSessionItem {
  id: string;
  subject: string;
  started_at: string;
  focus_seconds: number;
}

export interface ActivityDistributionItem {
  name: string;
  seconds: number;
  value: number;
  durationFormatted: string;
  sessionCount: number;
  percent: number;
}

export interface DashboardPersonalActivityData {
  status: LiveStatus;
  isSessionActive: boolean;
  isBreak: boolean;
  currentSubject: string;
  inFlightSeconds: number;
  currentSession: LiveSessionRow | null;
  todayTotalSeconds: number;
  todaySessionCount: number;
  recentSessions: RecentSessionItem[];
  activityDistribution: ActivityDistributionItem[];
  hasDistributionData: boolean;
  loading: boolean;
  startTimer: (subject: string) => Promise<void>;
  pauseTimer: () => Promise<void>;
  resumeTimer: () => Promise<void>;
  stopTimer: () => Promise<void>;
}

export function useDashboardPersonalActivity(): DashboardPersonalActivityData {
  const { me, session, startTimer, pauseTimer, resumeTimer, stopTimer } = useLiveSessions();
  const analytics = useStudyAnalytics();
  const { user, profile } = useAuth();
  const [recentSessions, setRecentSessions] = useState<RecentSessionItem[]>([]);
  const [recentLoading, setRecentLoading] = useState(true);
  const [, setTick] = useState(0);

  // Live 1-second clock tick for active session
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const now = Date.now();
  const isSessionActive =
    !!me &&
    (me.status === "studying" ||
      me.status === "coding" ||
      me.status === "reading" ||
      me.status === "break" ||
      me.status === "paused");

  const isBreak = me?.status === "break" || me?.status === "paused";
  const mySessionMs = me ? getMemberSessionMs(me, now, profile?.id || "") : 0;
  const inFlightSeconds = isSessionActive ? Math.floor(mySessionMs / 1000) : 0;
  const currentSubject =
    me?.subject && me.subject !== "—" ? me.subject : me ? statusMeta[me.status]?.label : "Study Session";

  // Fetch recent completed sessions from Supabase
  useEffect(() => {
    if (!user) {
      setRecentSessions([]);
      setRecentLoading(false);
      return;
    }

    let cancelled = false;
    (async () => {
      setRecentLoading(true);
      const { data, error } = await supabase
        .from("study_sessions")
        .select("id, subject, started_at, focus_seconds, study_activities(name)")
        .eq("user_id", user.id)
        .order("started_at", { ascending: false })
        .limit(5);

      if (!cancelled) {
        if (!error && data) {
          const items: RecentSessionItem[] = data.map((d: any) => ({
            id: d.id,
            subject: d.study_activities?.name || d.subject || "Untagged",
            started_at: d.started_at,
            focus_seconds: d.focus_seconds || 0,
          }));
          setRecentSessions(items);
        }
        setRecentLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user, analytics.today.sessionCount]);

  // Derived today focus seconds and session counts
  const todayTotalSeconds = analytics.today.totalFocusSeconds + inFlightSeconds;
  const todaySessionCount = analytics.today.sessionCount + (isSessionActive ? 1 : 0);

  // Derived Activity Distribution Breakdown
  const { activityDistribution, hasDistributionData } = useMemo(() => {
    const list = analytics.today.activityBreakdown.map((item) => ({ ...item }));

    if (inFlightSeconds > 0 && currentSubject) {
      const key = normalizeActivityKey(currentSubject);
      const existingIdx = list.findIndex((a) => normalizeActivityKey(a.name) === key);
      if (existingIdx >= 0) {
        list[existingIdx].totalFocusSeconds += inFlightSeconds;
      } else {
        list.push({
          activityId: null,
          name: cleanActivityDisplayName(currentSubject),
          totalFocusSeconds: inFlightSeconds,
          sessionCount: 1,
        });
      }
    }

    const totalSeconds = list.reduce((sum, item) => sum + item.totalFocusSeconds, 0);
    const sorted = list
      .filter((item) => item.totalFocusSeconds > 0)
      .sort((a, b) => b.totalFocusSeconds - a.totalFocusSeconds);

    const items: ActivityDistributionItem[] = sorted.map((item) => ({
      name: item.name,
      seconds: item.totalFocusSeconds,
      value: Number((item.totalFocusSeconds / 3600).toFixed(2)),
      durationFormatted: formatHumanHours(item.totalFocusSeconds / 3600),
      sessionCount: item.sessionCount,
      percent: totalSeconds > 0 ? Math.round((item.totalFocusSeconds / totalSeconds) * 100) : 0,
    }));

    return {
      activityDistribution: items,
      hasDistributionData: items.length > 0,
    };
  }, [analytics.today.activityBreakdown, inFlightSeconds, currentSubject]);

  return {
    status: me?.status ?? "offline",
    isSessionActive,
    isBreak,
    currentSubject,
    inFlightSeconds,
    currentSession: session,
    todayTotalSeconds,
    todaySessionCount,
    recentSessions,
    activityDistribution,
    hasDistributionData,
    loading: (analytics.loading || recentLoading) && !!user,
    startTimer,
    pauseTimer,
    resumeTimer,
    stopTimer,
  };
}
