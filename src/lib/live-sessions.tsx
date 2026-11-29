import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { colorForId, initialsFromName, useAuth, type Profile } from "@/lib/auth";
import { networkStatusService } from "@/lib/offline/use-network-status";
import { syncQueueManager } from "@/lib/offline/sync-queue.model";
import { saveOfflineStudySession } from "@/lib/offline/offline-sessions-cache";

import { studySessionsRepository as ssRepo, type StudySessionRow } from "@/lib/repositories/study-sessions.repository";
import { calculateIndividualStreak, calculateTeamStreak, calculateTodayFocusSeconds } from "@/lib/analytics-engine";
import { cleanActivityDisplayName, normalizeActivityKey } from "@/lib/activity-normalization";
import { roostWidgetBridge } from "@/lib/services/roost-widget-bridge";
import { timerNotificationService } from "@/lib/services/timer-notification.service";
import { calcFocusSeconds, isSessionExpired, MAX_FOCUS_SECONDS, generateDeterministicSessionId } from "@/lib/session-lifecycle";
import { notificationService } from "@/lib/services/notification.service";
import { platformNotificationScheduler } from "@/lib/services/platform-notification-scheduler";
import { SessionSummaryDialog } from "@/components/hive/session-summary-dialog";

export interface SessionSummaryData {
  subject: string;
  focus_seconds: number;
  break_seconds: number;
  pause_count?: number;
  started_at: string;
  ended_at: string;
}

export type LiveStatus = "studying" | "break" | "coding" | "reading" | "online" | "offline" | "paused";

export interface LiveSessionRow {
  user_id: string;
  status: string;
  subject: string;
  session_start: string | null;
  break_start: string | null;
  accumulated_break_seconds?: number;
  today_hours: number;
  streak: number;
  notes: string | null;
  updated_at: string;
}

export interface Member {
  user_id: string;
  name: string;
  initials: string;
  department: string;
  color: string;
  avatar_url: string | null;
  status: LiveStatus;
  subject: string;
  session_start: string | null;
  break_start: string | null;
  accumulated_break_seconds?: number;
  today_hours: number;
  streak: number;
  online: boolean;
  updated_at?: string | null;
}

interface Ctx {
  members: Member[];
  me: Member | null;
  session: LiveSessionRow | null;
  ready: boolean;
  teamStreak: number;
  completedSessionSummary: SessionSummaryData | null;
  dismissSessionSummary: () => void;
  updateMine: (patch: Partial<Omit<LiveSessionRow, "user_id" | "updated_at">>) => Promise<void>;
  logStudySession: (payload: {
    subject: string;
    started_at: string;
    ended_at: string;
    focus_seconds: number;
    break_seconds: number;
    notes?: string | null;
    activity_id?: string | null;
    checkpoint_seconds?: number | null;
    pause_count?: number | null;
    session_outcome?: string | null;
  }) => Promise<void>;
  startTimer: (subject: string, activityId?: string | null, notes?: string | null) => Promise<void>;
  pauseTimer: () => Promise<void>;
  resumeTimer: () => Promise<void>;
  stopTimer: () => Promise<void>;
}

const LiveCtx = createContext<Ctx | null>(null);

export function LiveSessionsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [completedSessionSummary, setCompletedSessionSummary] = useState<SessionSummaryData | null>(null);
  const dismissSessionSummary = useCallback(() => setCompletedSessionSummary(null), []);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [sessions, setSessions] = useState<LiveSessionRow[]>([]);
  const [studySessions, setStudySessions] = useState<StudySessionRow[]>([]);
  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set());
  const [ready, setReady] = useState(false);
  const meIdRef = useRef<string | null>(null);

  useEffect(() => { meIdRef.current = user?.id ?? null; }, [user?.id]);

  // Fetch initial data + subscribe to postgres_changes
  useEffect(() => {
    if (!user) {
      setProfiles([]);
      setSessions([]);
      setStudySessions([]);
      setReady(false);
      return;
    }
    let cancelled = false;
    (async () => {
      const [p, s, ss] = await Promise.all([
        supabase.from("profiles").select("*"),
        supabase.from("live_sessions").select("*"),
        supabase.from("study_sessions").select("*"),
      ]);
      let profileList = (p.data as unknown as Profile[]) || [];
      if (profileList.length === 0 && user) {
        profileList = [{
          id: user.id,
          full_name: user.user_metadata?.full_name || "Balraju Konne",
          department: "Computer Science",
          semester: "Sem 6",
          about: "",
          skills: [],
          interests: [],
          avatar_url: null,
          daily_goal_hours: 4,
          weekly_goal_hours: 28,
          timezone: "Asia/Kolkata",
        }];
      } else if (profileList.length > 0) {
        // Guarantee uniqueness of profiles by id to prevent duplicate keys in members list
        const profileMap = new Map<string, Profile>();
        for (const prof of profileList) {
          if (!profileMap.has(prof.id)) {
            profileMap.set(prof.id, prof);
          }
        }
        profileList = Array.from(profileMap.values());
      }
      setProfiles(profileList);
      if (s.data) setSessions(s.data as unknown as LiveSessionRow[]);
      if (ss.data) {
        const rawSessions = ss.data as unknown as StudySessionRow[];
        // Deduplicate duplicate sessions sharing identical user, subject, and started_at
        const seenMap = new Map<string, StudySessionRow>();
        const dupIds: string[] = [];
        const cleanSessions: StudySessionRow[] = [];
        for (const sess of rawSessions) {
          const key = `${sess.user_id}_${sess.subject}_${sess.started_at}`;
          const existing = seenMap.get(key);
          if (existing) {
            if ((sess.focus_seconds || 0) > (existing.focus_seconds || 0)) {
              dupIds.push(existing.id);
              seenMap.set(key, sess);
              const idx = cleanSessions.findIndex((x) => x.id === existing.id);
              if (idx >= 0) cleanSessions[idx] = sess;
            } else {
              dupIds.push(sess.id);
            }
          } else {
            seenMap.set(key, sess);
            cleanSessions.push(sess);
          }
        }
        setStudySessions(cleanSessions);
        // Only run remote deletion if explicitly authenticated, deduplicated, and guarded against repeated firing
        if (dupIds.length > 0 && user?.id) {
          console.warn("[LiveSessionsProvider] Cleaning up duplicate legacy sessions:", dupIds);
          // Delete only rows belonging to the current user to honor RLS own-row policy
          for (const dId of dupIds) {
            void supabase.from("study_sessions").delete().eq("id", dId).eq("user_id", user.id);
          }
        }
      }
      setReady(true);
    })();

    const channelId = `hive-workspace-${user.id}-${Math.random().toString(36).slice(2, 7)}`;
    const channel = supabase
      .channel(channelId)
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, (payload) => {
        setProfiles((prev) => applyChange(prev, payload, "id"));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "live_sessions" }, (payload) => {
        setSessions((prev) => applyChange(prev, payload, "user_id"));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "study_sessions" }, (payload) => {
        console.log("[STUDY_TIMER_TRACE] Step 14: Global Realtime event received for study_sessions", payload);
        setStudySessions((prev) => applyChange(prev, payload, "id"));
      })
      .subscribe();

    const unsubRepo = ssRepo.subscribe(() => {
      console.log("[STUDY_TIMER_TRACE] Step 13 -> Global repository listener fired in LiveSessionsProvider");
      supabase.from("study_sessions").select("*").then(({ data }) => {
        if (data) setStudySessions(data as unknown as StudySessionRow[]);
      });
    });

    return () => {
      cancelled = true;
      unsubRepo();
      void supabase.removeChannel(channel);
    };
  }, [user]);

  // Presence tracking
  useEffect(() => {
    if (!user) return;
    const presenceChannelId = `hive-presence-${user.id}-${Math.random().toString(36).slice(2, 7)}`;
    const channel = supabase.channel(presenceChannelId, {
      config: { presence: { key: user.id } },
    });
    channel.on("presence", { event: "sync" }, () => {
      const state = channel.presenceState();
      setOnlineIds(new Set(Object.keys(state)));
    });
    channel.subscribe(async (status) => {
      if (status === "SUBSCRIBED") {
        await channel.track({ online_at: new Date().toISOString() });
      }
    });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user]);

  // Set default status to 'online' when user connects and there's no active session
  useEffect(() => {
    if (!user) return;
    (async () => {
      const { data } = await supabase.from("live_sessions").select("*").eq("user_id", user.id).maybeSingle();
      if (!data) {
        await supabase.from("live_sessions").insert({ user_id: user.id, status: "online" });
      } else if (data.status === "offline" && !data.session_start) {
        await supabase.from("live_sessions").update({ status: "online" }).eq("user_id", user.id);
      }
    })();
  }, [user]);

  const lastLocalActionRef = useRef(0);

  const updateMine = useCallback(async (patch: Partial<Omit<LiveSessionRow, "user_id" | "updated_at">>) => {
    lastLocalActionRef.current = Date.now();
    const id = meIdRef.current || user?.id;
    if (!id) return;
    const nowIso = new Date().toISOString();
    // Optimistically update local session state
    setSessions((prev) => {
      const idx = prev.findIndex((s) => s.user_id === id);
      if (idx === -1) {
        return [
          ...prev,
          {
            user_id: id,
            status: "studying",
            subject: "—",
            session_start: null,
            break_start: null,
            notes: null,
            updated_at: nowIso,
            ...patch,
          } as LiveSessionRow,
        ];
      }
      const next = prev.slice();
      next[idx] = { ...next[idx], ...patch, updated_at: nowIso };
      return next;
    });
    try {
      if (networkStatusService.isOnline) {
        await supabase.from("live_sessions").update({ ...patch, updated_at: nowIso }).eq("user_id", id);
      }
    } catch {
      // Offline fallback: state already updated locally
    }
  }, [user?.id]);

  const logStudySession = useCallback(async (payload: {
    subject: string;
    started_at: string;
    ended_at: string;
    focus_seconds: number;
    break_seconds: number;
    notes?: string | null;
    activity_id?: string | null;
    checkpoint_seconds?: number | null;
    pause_count?: number | null;
    session_outcome?: string | null;
  }) => {
    console.log("[STUDY_TIMER_TRACE] Step 4: logStudySession() entered", payload);
    const id = meIdRef.current || user?.id;
    if (!id) {
      console.error("[STUDY_TIMER_TRACE] Step 4 CRITICAL: No authenticated user ID available to persist session!");
      throw new Error("Cannot persist study session: No authenticated user ID");
    }

    // Refresh JWT session proactively before writing to DB if close to expiry (prevents RLS 42501 on 2.4h sessions)
    try {
      const { data: authSessionData } = await supabase.auth.getSession();
      if (authSessionData?.session?.expires_at) {
        const expiresAtSec = authSessionData.session.expires_at;
        const nowSec = Math.floor(Date.now() / 1000);
        if (expiresAtSec - nowSec < 120) {
          await supabase.auth.refreshSession();
        }
      }
    } catch (authErr) {
      console.warn("[STUDY_TIMER_TRACE] Auth session refresh pre-check failed, continuing write flow:", authErr);
    }

    const { activity_id, subject, checkpoint_seconds, pause_count, session_outcome, ...rest } = payload;
    let finalActivityId = activity_id ?? null;
    let finalSubject = cleanActivityDisplayName(subject);

    if (finalSubject && finalSubject !== "—") {
      try {
        const { data: userActivities } = await supabase
          .from("study_activities")
          .select("id, name")
          .eq("user_id", id);

        const targetKey = normalizeActivityKey(finalSubject);
        const matched = (userActivities ?? []).find(
          (a) => normalizeActivityKey(a.name) === targetKey
        );

        if (matched) {
          finalActivityId = matched.id;
          finalSubject = matched.name; // Reuse canonical display name (e.g. "FLAT")
        } else if (!finalActivityId && networkStatusService.isOnline) {
          const { data: created } = await supabase
            .from("study_activities")
            .upsert(
              { user_id: id, name: finalSubject, last_used_at: new Date().toISOString() },
              { onConflict: "user_id,name" }
            )
            .select("id, name")
            .maybeSingle();
          if (created?.id) {
            finalActivityId = created.id;
            finalSubject = created.name;
          }
        }
      } catch {
        // Fallback gracefully
      }
    }

    const deterministicId = generateDeterministicSessionId(id, rest.started_at);
    const sessionPayload = {
      id: deterministicId,
      user_id: id,
      subject: finalSubject || "Untagged",
      ...rest,
      activity_id: finalActivityId,
      checkpoint_seconds: checkpoint_seconds ?? null,
      pause_count: pause_count ?? null,
      session_outcome: session_outcome ?? null,
    };
    console.log("[STUDY_TIMER_TRACE] Step 5: Session payload constructed", sessionPayload);

    if (networkStatusService.isOnline) {
      console.log("[STUDY_TIMER_TRACE] Step 6: Calling studySessionsRepository.create()", sessionPayload);
      try {
        const createdRow = await ssRepo.create(sessionPayload);
        console.log("[STUDY_TIMER_TRACE] Step 6 SUCCESS: studySessionsRepository.create() returned", createdRow);
        if (finalActivityId) {
          await supabase.from("study_activities").update({ last_used_at: new Date().toISOString() }).eq("id", finalActivityId);
        }
      } catch (err: any) {
        if (err?.name === "ConflictError" || err?.message?.includes("CONFLICT")) {
          console.error("[STUDY_TIMER_TRACE] Step 6 FATAL CONFLICT: Not enqueuing to offline cache:", err);
          throw err;
        }
        console.warn("[STUDY_TIMER_TRACE] Step 6 NETWORK FALLBACK: ssRepo.create() failed, persisting to offline queue", err);
        const localSession = { created_at: new Date().toISOString(), ...sessionPayload };
        saveOfflineStudySession(localSession);
        syncQueueManager.enqueue("study_session", "create", sessionPayload as Record<string, unknown>);
      }
    } else {
      console.log("[STUDY_TIMER_TRACE] Step 6 (Offline Mode): Saving to offline cache & sync queue");
      const localSession = { created_at: new Date().toISOString(), ...sessionPayload };

      saveOfflineStudySession(localSession);
      syncQueueManager.enqueue("study_session", "create", sessionPayload as Record<string, unknown>);
    }
  }, [user?.id]);

  const members = useMemo<Member[]>(() => {
    const byUser: Record<string, LiveSessionRow> = {};
    for (const s of sessions) byUser[s.user_id] = s;

    const getTodayHoursForUser = (userId: string) => {
      return calculateTodayFocusSeconds(userId, studySessions as any[]) / 3600;
    };

    const getStreakForUser = (userId: string) => {
      return calculateIndividualStreak(userId, studySessions as any[]);
    };

    return profiles.map((p) => {
      const s = byUser[p.id];
      const isCurrentMember = p.id === user?.id;
      const online = onlineIds.has(p.id) || isCurrentMember;
      const rawStatus = (s?.status ?? (isCurrentMember ? "online" : "offline")) as LiveStatus;
      const status: LiveStatus = online ? rawStatus : "offline";
      return {
        user_id: p.id,
        name: p.full_name || "Unnamed",
        initials: initialsFromName(p.full_name || "?"),
        department: [p.department, p.semester].filter(Boolean).join(" · "),
        color: colorForId(p.id),
        avatar_url: p.avatar_url,
        status,
        subject: s?.subject ?? "—",
        session_start: s?.session_start ?? null,
        break_start: s?.break_start ?? null,
        accumulated_break_seconds: s?.accumulated_break_seconds ?? 0,
        today_hours: getTodayHoursForUser(p.id),
        streak: getStreakForUser(p.id),
        online,
        updated_at: s?.updated_at ?? null,
      };
    }).sort((a, b) => a.name.localeCompare(b.name));
  }, [profiles, sessions, studySessions, onlineIds, user?.id]);

  const teamStreak = useMemo(() => {
    const activeMemberIds = profiles.map((p) => p.id);
    if (activeMemberIds.length === 0 || studySessions.length === 0) return 0;

    const dateUserMap = new Map<string, Set<string>>();
    for (const ss of studySessions) {
      if (!activeMemberIds.includes(ss.user_id)) continue;
      const d = new Date(ss.started_at);
      const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      if (!dateUserMap.has(dateStr)) {
        dateUserMap.set(dateStr, new Set());
      }
      dateUserMap.get(dateStr)!.add(ss.user_id);
    }

    const everyoneStudied = (dateStr: string) => {
      const users = dateUserMap.get(dateStr);
      if (!users) return false;
      return activeMemberIds.every((id) => users.has(id));
    };

    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    
    const yesterday = new Date();
    yesterday.setDate(now.getDate() - 1);
    const yesterdayStr = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(yesterday.getDate()).padStart(2, "0")}`;

    if (!everyoneStudied(todayStr) && !everyoneStudied(yesterdayStr)) {
      return 0;
    }

    let streak = 0;
    let currentDate = everyoneStudied(todayStr) ? now : yesterday;

    while (true) {
      const currentStr = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, "0")}-${String(currentDate.getDate()).padStart(2, "0")}`;
      if (everyoneStudied(currentStr)) {
        streak++;
        currentDate = new Date(currentDate);
        currentDate.setDate(currentDate.getDate() - 1);
      } else {
        break;
      }
    }

    return streak;
  }, [profiles, studySessions]);

  const me = members.find((m) => m.user_id === user?.id) ?? null;
  const session = user ? sessions.find((s) => s.user_id === user.id) ?? null : null;
  const sessionRef = useRef(session);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  // Reconcile and adopt session state from native Android widget if started/updated outside app
  const reconcileWidgetState = useCallback(async () => {
    if (!user) return;
    if (isStoppingTimerRef.current) return;
    if (Date.now() - lastLocalActionRef.current < 3000) return;

    // 1. Drain pending finalized session from Android widget if stopped outside the app
    try {
      const pending = await roostWidgetBridge.getPendingFinalizedSession();
      if (pending && pending.hasPending && pending.sessionJson) {
        const data = JSON.parse(pending.sessionJson);
        if (data.userId && data.started_at && data.focus_seconds != null) {
          const canonicalId = generateDeterministicSessionId(data.userId, data.started_at);
          await ssRepo.create({
            id: canonicalId,
            user_id: data.userId,
            subject: data.subject || "Study Session",
            started_at: data.started_at,
            ended_at: data.ended_at || new Date().toISOString(),
            focus_seconds: data.focus_seconds,
            break_seconds: data.break_seconds || 0,
            session_outcome: "completed",
          });
          await roostWidgetBridge.clearPendingFinalizedSession();
          await updateMine({ status: "online", session_start: null, break_start: null });
        }
      }
    } catch (handoffErr) {
      console.warn("[LiveSessions] Widget handoff error:", handoffErr);
    }

    try {
      const widgetState = await roostWidgetBridge.getWidgetSessionState();
      if (!widgetState) return;

      const currentSession = sessionRef.current;
      const isWidgetActive = widgetState.status === "studying" || widgetState.status === "paused";
      const isAppActive = currentSession?.status === "studying" || currentSession?.status === "paused" || currentSession?.status === "coding" || currentSession?.status === "reading";

      if (isWidgetActive && widgetState.sessionStart) {
        const widgetStartMs = new Date(widgetState.sessionStart).getTime();
        const appStartMs = currentSession?.session_start ? new Date(currentSession.session_start).getTime() : 0;

        let lastStoppedMs = 0;
        if (typeof window !== "undefined") {
          try {
            lastStoppedMs = parseInt(localStorage.getItem(`roost_last_stopped_${user.id}`) || "0", 10) || 0;
          } catch {}
        }

        // If widget session timestamp is older than or equal to our last stopped session, do not resurrect
        if (widgetStartMs > 0 && widgetStartMs <= lastStoppedMs) {
          return;
        }

        if (!isAppActive || widgetStartMs > appStartMs || widgetState.status !== currentSession?.status) {
          if (widgetState.sessionStart && typeof window !== "undefined") {
            try {
              localStorage.setItem(`roost_session_start_${user.id}`, widgetState.sessionStart);
              localStorage.setItem(`roost_break_sec_${user.id}`, String(widgetState.accumulatedBreakSec || 0));
            } catch {}
          }

          await updateMine({
            status: widgetState.status as LiveStatus,
            subject: widgetState.subject || "Study Session",
            session_start: widgetState.sessionStart,
            break_start: widgetState.breakStart || null,
          });

          if (widgetState.status === "studying") {
            void timerNotificationService.startSession(widgetState.subject || "Study Session", widgetState.elapsedFocusSeconds || 0);
          } else if (widgetState.status === "paused") {
            void timerNotificationService.updateSession("paused", widgetState.subject || "Study Session", widgetState.elapsedFocusSeconds || 0);
          }
        }
      }
    } catch (err) {
      console.warn("[LiveSessions] reconcileWidgetState error:", err);
    }
  }, [user, updateMine]);

  useEffect(() => {
    void reconcileWidgetState();

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void reconcileWidgetState();
      }
    };
    const onFocus = () => {
      void reconcileWidgetState();
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("focus", onFocus);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("focus", onFocus);
    };
  }, [reconcileWidgetState]);

  // Synchronize active study session state & credentials with Roost native widgets
  useEffect(() => {
    if (!user) {
      void roostWidgetBridge.syncCredentials(null, null);
      void roostWidgetBridge.syncSession("offline", "—", null, null, 0);
      return;
    }

    void roostWidgetBridge.syncCredentials(user.id, user.user_metadata?.full_name || null);

    let accumulatedBreakSec = 0;
    if (typeof window !== "undefined") {
      try {
        const val = localStorage.getItem(`roost_break_sec_${user.id}`);
        accumulatedBreakSec = val ? parseInt(val, 10) || 0 : 0;
      } catch {}
    }

    const currentStatus = session?.status || "online";
    const currentSubject = session?.subject || "—";
    const sessionStart = session?.session_start || null;
    const breakStart = session?.break_start || null;

    void roostWidgetBridge.syncSession(
      currentStatus,
      currentSubject,
      sessionStart,
      breakStart,
      accumulatedBreakSec
    );
  }, [user, session]);

  const startTimer = useCallback(async (newSubject: string, activityId?: string | null, newNotes?: string | null) => {
    const id = meIdRef.current || user?.id;
    if (!id) return;
    const cleanSub = cleanActivityDisplayName(newSubject);
    if (!cleanSub || cleanSub.trim() === "" || cleanSub === "—") {
      console.warn("[startTimer] Subject is required to start a session.");
      return;
    }
    const sessionStart = new Date().toISOString();
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(`roost_break_sec_${id}`, "0");
        localStorage.setItem(`roost_session_start_${id}`, sessionStart);
      } catch {}
    }
    await updateMine({
      status: "studying",
      subject: cleanSub,
      session_start: sessionStart,
      break_start: null,
      notes: newNotes?.trim() || null,
    });
    void timerNotificationService.startSession(cleanSub, 0);
    void roostWidgetBridge.syncSession("studying", cleanSub, sessionStart, null, 0);
  }, [updateMine, user?.id]);

  const pauseTimer = useCallback(async () => {
    const current = session?.status;
    if (current !== "studying" && current !== "coding" && current !== "reading") return;
    const id = meIdRef.current || user?.id;
    let currentBreak = 0;
    if (id && session?.session_start && typeof window !== "undefined") {
      try {
        const stored = parseInt(localStorage.getItem(`roost_pause_count_${id}_${session.session_start}`) || "0", 10) || 0;
        localStorage.setItem(`roost_pause_count_${id}_${session.session_start}`, String(stored + 1));
        currentBreak = parseInt(localStorage.getItem(`roost_break_sec_${id}`) || "0", 10) || 0;
      } catch {}
    }
    const breakTime = new Date().toISOString();
    await updateMine({
      status: "paused",
      break_start: breakTime,
    });
    void timerNotificationService.updateSession("paused", session?.subject || "Study Session", 0);
    void roostWidgetBridge.syncSession("paused", session?.subject || "Study Session", session?.session_start, breakTime, currentBreak);
  }, [session, updateMine, user?.id]);

  const resumeTimer = useCallback(async () => {
    const id = meIdRef.current || user?.id;
    let newAccum = 0;
    if (session?.break_start && id && typeof window !== "undefined") {
      const elapsedBreakSec = Math.floor((Date.now() - new Date(session.break_start).getTime()) / 1000);
      try {
        const currentBreak = parseInt(localStorage.getItem(`roost_break_sec_${id}`) || "0", 10) || 0;
        newAccum = currentBreak + Math.max(0, elapsedBreakSec);
        localStorage.setItem(`roost_break_sec_${id}`, String(newAccum));
      } catch {}
    }
    await updateMine({
      status: "studying",
      break_start: null,
      accumulated_break_seconds: newAccum,
    } as any);
    void timerNotificationService.updateSession("running", session?.subject || "Study Session", 0);
    void roostWidgetBridge.syncSession("studying", session?.subject || "Study Session", session?.session_start, null, newAccum);
  }, [session, updateMine, user?.id]);

  const isStoppingTimerRef = useRef(false);
  const stoppedSessionStartsRef = useRef<Set<string>>(new Set());
  // ponytail: stable ref so auto-finalize can call stopTimer without circular useCallback dep
  const stopTimerRef = useRef<() => Promise<void>>(async () => {});

  const stopTimer = useCallback(async () => {
    if (isStoppingTimerRef.current) return;
    isStoppingTimerRef.current = true;
    lastLocalActionRef.current = Date.now();
    try {
      const id = meIdRef.current || user?.id || session?.user_id;
      const rawSession = session;
      let startedAt = rawSession?.session_start ? new Date(rawSession.session_start).getTime() : null;
      
      // Fallback to local storage session start if session state was temporarily null
      if (!startedAt && id && typeof window !== "undefined") {
        const storedStart = localStorage.getItem(`roost_session_start_${id}`);
        if (storedStart) startedAt = new Date(storedStart).getTime();
      }

      if (startedAt) {
        if (!id) {
          console.error("[stopTimer] Cannot persist session: No user authenticated");
          return;
        }

        const sessionKey = `${id}_${new Date(startedAt).toISOString()}`;
        if (stoppedSessionStartsRef.current.has(sessionKey)) {
          console.warn("[stopTimer] Deduplicating repeat stop call for session:", sessionKey);
          return;
        }
        stoppedSessionStartsRef.current.add(sessionKey);

        let accumulatedBreakSec = 0;
        if (typeof window !== "undefined") {
          try {
            accumulatedBreakSec = parseInt(localStorage.getItem(`roost_break_sec_${id}`) || "0", 10) || 0;
          } catch {}
        }
        const activeBreakStartMs = rawSession?.break_start ? new Date(rawSession.break_start).getTime() : 0;
        const focusSeconds = calcFocusSeconds(startedAt, Date.now(), accumulatedBreakSec, activeBreakStartMs);
        // Note: accumulatedBreakSec passed here does NOT include the active break;
        // calcFocusSeconds handles the active break separately via activeBreakStartMs.
        // Re-derive total break seconds for the historical record:
        const currentBreakSec = activeBreakStartMs > 0
          ? Math.max(0, Math.floor((Date.now() - activeBreakStartMs) / 1000))
          : 0;
        const totalBreakSec = accumulatedBreakSec + currentBreakSec;
        const focusHours = focusSeconds / 3600;
        const base = Number(me?.today_hours ?? 0);

        let pauseCount = 0;
        if (rawSession?.session_start && typeof window !== "undefined") {
          try {
            pauseCount = parseInt(localStorage.getItem(`roost_pause_count_${id}_${rawSession.session_start}`) || "0", 10) || 0;
          } catch {}
        }

        const sessionSubject = (rawSession?.subject && rawSession.subject !== "—" ? rawSession.subject : null) || "Study Session";
        const immutableSnapshot = {
          subject: sessionSubject,
          started_at: new Date(startedAt).toISOString(),
          ended_at: new Date().toISOString(),
          focus_seconds: focusSeconds,
          break_seconds: totalBreakSec,
          notes: rawSession?.notes || null,
          pause_count: pauseCount,
          session_outcome: "completed",
        };

        // Clear local storage tokens immediately
        if (typeof window !== "undefined" && id) {
          try {
            localStorage.setItem(`roost_last_stopped_${id}`, String(Date.now()));
            localStorage.removeItem(`roost_session_start_${id}`);
            localStorage.removeItem(`roost_break_sec_${id}`);
            if (rawSession?.session_start) {
              localStorage.removeItem(`roost_pause_count_${id}_${rawSession.session_start}`);
              localStorage.removeItem(`roost_checkpoint_${id}_${rawSession.session_start}_sec`);
              localStorage.removeItem(`roost_checkpoint_${id}_${rawSession.session_start}_fired`);
            }
          } catch {}
        }

        const nowIso = new Date().toISOString();
        // Optimistically clear local live session immediately with updated_at so timer stops ticking and stale realtime events are ignored
        setSessions((prev) =>
          prev.map((s) =>
            s.user_id === id
              ? {
                  ...s,
                  status: "online",
                  subject: "—",
                  session_start: null,
                  break_start: null,
                  today_hours: Number((base + focusHours).toFixed(4)),
                  notes: null,
                  updated_at: nowIso,
                }
              : s
          )
        );

        // Immediately sync online status to Android native widget
        void roostWidgetBridge.syncSession("online", "—", null, null, 0);

        // 1. Authoritative persistence FIRST
        await logStudySession(immutableSnapshot);

        // 2. Trigger Session Summary Card display immediately upon confirmed persistence
        setCompletedSessionSummary({
          subject: immutableSnapshot.subject,
          focus_seconds: immutableSnapshot.focus_seconds,
          break_seconds: immutableSnapshot.break_seconds,
          pause_count: immutableSnapshot.pause_count,
          started_at: immutableSnapshot.started_at,
          ended_at: immutableSnapshot.ended_at,
        });

        // 3. Sync remote live session state
        await updateMine({
          status: "online",
          subject: "—",
          session_start: null,
          break_start: null,
          today_hours: Number((base + focusHours).toFixed(4)),
          notes: null,
        });

        // 4. Complete notification and dispatch in-app notification
        await timerNotificationService.completeSession(immutableSnapshot.subject, focusSeconds);

        const focusMins = Math.round(focusSeconds / 60);
        notificationService.dispatchNotification({
          type: "study_completed",
          title: "Study Session Completed 🎉",
          description: `You completed ${focusMins}m of focus on ${immutableSnapshot.subject}.`,
          user_id: id,
          entity_type: "study_goal",
        });

        await roostWidgetBridge.syncSession("online", "—", null, null, 0);
      } else {
        if (typeof window !== "undefined" && id) {
          try {
            localStorage.setItem(`roost_last_stopped_${id}`, String(Date.now()));
            localStorage.removeItem(`roost_session_start_${id}`);
            localStorage.removeItem(`roost_break_sec_${id}`);
          } catch {}
        }
        await updateMine({ status: "online", subject: "—", session_start: null, break_start: null });
        await timerNotificationService.dismiss();
        await roostWidgetBridge.syncSession("online", "—", null, null, 0);
      }
    } finally {
      isStoppingTimerRef.current = false;
    }
  }, [me?.today_hours, session, updateMine, logStudySession, user?.id]);

  // Keep stopTimerRef current so auto-finalize always calls the latest closure
  useEffect(() => { stopTimerRef.current = stopTimer; }, [stopTimer]);

  /**
   * Check if the active session has exceeded the 6-hour focus cap and auto-finalize.
   * Called on every foreground re-entry. stopTimer is idempotent — safe to call multiple times.
   */
  const checkAndAutoFinalize = useCallback(async () => {
    const s = sessionRef.current;
    if (!s?.session_start) return;
    const isActive = s.status === "studying" || s.status === "paused" || s.status === "break" || s.status === "coding" || s.status === "reading";
    if (!isActive) return;
    const id = meIdRef.current;
    let accBreak = 0;
    if (id && typeof window !== "undefined") {
      try { accBreak = parseInt(localStorage.getItem(`roost_break_sec_${id}`) || "0", 10) || 0; } catch {}
    }
    const activeBreakStartMs = s.break_start ? new Date(s.break_start).getTime() : 0;
    const startMs = new Date(s.session_start).getTime();
    if (isSessionExpired(startMs, Date.now(), accBreak, activeBreakStartMs)) {
      console.warn("[LiveSessions] Session exceeded 6-hour focus cap — auto-finalizing");
      await stopTimerRef.current();
    }
  }, []);

  // On hydration completion and every foreground re-entry, check if an active session exceeded 6 hours
  useEffect(() => {
    if (ready && session?.session_start) {
      void checkAndAutoFinalize();
    }
  }, [ready, session?.session_start, session?.status, checkAndAutoFinalize]);

  useEffect(() => {
    const onFg = () => void checkAndAutoFinalize();
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") onFg(); });
    window.addEventListener("focus", onFg);
    return () => {
      document.removeEventListener("visibilitychange", onFg);
      window.removeEventListener("focus", onFg);
    };
  }, [checkAndAutoFinalize]);

  // Reactive native widget bridge synchronization
  useEffect(() => {
    if (!session || !user?.id) return;
    let accum = 0;
    if (typeof window !== "undefined") {
      try {
        accum = parseInt(localStorage.getItem(`roost_break_sec_${user.id}`) || "0", 10) || 0;
      } catch {}
    }
    void roostWidgetBridge.syncSession(
      session.status || "online",
      session.subject || "—",
      session.session_start,
      session.break_start,
      accum
    );
  }, [session, user?.id]);

  // Global notification action listeners (works across all routes & background)
  useEffect(() => {
    timerNotificationService.setActionHandler((action) => {
      if (action === "pause") {
        void pauseTimer();
      } else if (action === "resume") {
        void resumeTimer();
      } else if (action === "stop") {
        void stopTimer();
      }
    });
  }, [pauseTimer, resumeTimer, stopTimer]);

  return (
    <LiveCtx.Provider value={{
      members, me, session, ready, teamStreak,
      completedSessionSummary, dismissSessionSummary,
      updateMine, logStudySession,
      startTimer, pauseTimer, resumeTimer, stopTimer,
    }}>
      {children}
      <SessionSummaryDialog summary={completedSessionSummary} onClose={dismissSessionSummary} />
    </LiveCtx.Provider>
  );
}

const FALLBACK_LIVE: Ctx = {
  members: [],
  me: null,
  session: null,
  ready: false,
  teamStreak: 0,
  completedSessionSummary: null,
  dismissSessionSummary: () => {},
  updateMine: async () => {},
  logStudySession: async () => {},
  startTimer: async () => {},
  pauseTimer: async () => {},
  resumeTimer: async () => {},
  stopTimer: async () => {},
};

export function useLiveSessions(): Ctx {
  const c = useContext(LiveCtx);
  if (!c) {
    if (import.meta.env.DEV) console.warn("useLiveSessions called outside provider — fallback (likely HMR).");
    return FALLBACK_LIVE;
  }
  return c;
}

function applyChange<T extends Record<string, any>>(prev: T[], payload: any, keyField: keyof T): T[] {
  if (payload.eventType === "DELETE") {
    const oldKey = payload.old?.[keyField];
    return prev.filter((r) => r[keyField] !== oldKey);
  }
  const row = payload.new as T;
  const idx = prev.findIndex((r) => r[keyField] === row[keyField]);
  if (idx === -1) return [...prev, row];

  // Protect against stale incoming changes overwriting newer local updates
  if (row.updated_at && prev[idx].updated_at) {
    const remoteTime = new Date(row.updated_at).getTime();
    const localTime = new Date(prev[idx].updated_at).getTime();
    if (remoteTime < localTime) {
      return prev; // Ignore older incoming remote change
    }
  }

  const next = prev.slice();
  next[idx] = row;
  return next;
}

export const statusMeta: Record<LiveStatus, { label: string; dot: string; icon: string }> = {
  studying: { label: "Studying", dot: "bg-status-studying", icon: "🟢" },
  break: { label: "On break", dot: "bg-status-break", icon: "☕" },
  coding: { label: "Coding", dot: "bg-status-coding", icon: "💻" },
  reading: { label: "Reading", dot: "bg-status-reading", icon: "📖" },
  paused: { label: "Paused", dot: "bg-status-break", icon: "⏸️" },
  online: { label: "Online", dot: "bg-status-studying", icon: "🟢" },
  offline: { label: "Offline", dot: "bg-status-offline", icon: "⚫" },
};

export function formatDuration(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(sec)}`;
}

export function formatHumanDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return "0m";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;

  if (h > 0) {
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  if (m > 0) {
    return s > 0 ? `${m}m ${s}s` : `${m}m`;
  }
  return `${s}s`;
}
