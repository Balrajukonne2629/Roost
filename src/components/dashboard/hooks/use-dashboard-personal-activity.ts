import { useMemo, useState, useEffect } from "react";
import { useLiveSessions, statusMeta, type LiveSessionRow, type LiveStatus } from "@/lib/live-sessions";
import { useStudyAnalytics } from "@/lib/study-analytics";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { studySessionsRepository } from "@/lib/repositories/study-sessions.repository";
import { getOfflineStudySessions } from "@/lib/offline/offline-sessions-cache";
import { getMemberSessionMs, normalizeActivityKey, cleanActivityDisplayName, formatHumanHours } from "@/lib/analytics-engine";

export interface RecentSessionItem {
  id: string;
  subject: string;
  started_at: string;
  focus_seconds: number;
  edited_at?: string | null;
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

  // Fetch recent completed sessions from Supabase and subscribe to repository mutations
  useEffect(() => {
    if (!user) {
      setRecentSessions([]);
      setRecentLoading(false);
      return;
    }

    let cancelled = false;
    const BASE_COLUMNS = "id, subject, started_at, focus_seconds, study_activities(name)";
    const fetchRecent = async () => {
      setRecentLoading(true);
      try {
        let itemsData: any[] = [];
        
        // 1. Primary query attempting to fetch full row including edited_at metadata
        const primaryRes = await supabase
          .from("study_sessions")
          .select("*, study_activities(name)")
          .eq("user_id", user.id)
          .order("started_at", { ascending: false })
          .limit(5);

        if (!primaryRes.error && primaryRes.data) {
          itemsData = primaryRes.data;
        } else {
          // Resilient fallback query matching canonical baseline schema without edited_at
          const fallbackRes = await supabase
            .from("study_sessions")
            .select(BASE_COLUMNS)
            .eq("user_id", user.id)
            .order("started_at", { ascending: false })
            .limit(5);
          if (fallbackRes.data) {
            itemsData = fallbackRes.data;
          }
        }

        // 2. Merge offline cache sessions if present
        const offline = getOfflineStudySessions().filter((s: any) => s.user_id === user.id);
        const sessionMap = new Map<string, any>();
        for (const s of itemsData) {
          sessionMap.set(s.id, s);
        }
        for (const off of offline) {
          if (!sessionMap.has(off.id)) {
            sessionMap.set(off.id, off);
          }
        }

        const sorted = Array.from(sessionMap.values()).sort(
          (a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime()
        );

        if (!cancelled) {
          const items: RecentSessionItem[] = sorted.slice(0, 5).map((d: any) => ({
            id: d.id,
            subject: d.study_activities?.name || d.subject || "Untagged",
            started_at: d.started_at,
            focus_seconds: d.focus_seconds || 0,
            edited_at: d.edited_at || null,
          }));
          setRecentSessions(items);
          setRecentLoading(false);
        }
      } catch (err) {
        console.error("[useDashboardPersonalActivity] fetchRecent error:", err);
        if (!cancelled) {
          setRecentLoading(false);
        }
      }
    };

    fetchRecent();

    const unsubRepo = studySessionsRepository.subscribe(() => {
      fetchRecent();
    });

    return () => {
      cancelled = true;
      unsubRepo();
    };
  }, [user]);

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
