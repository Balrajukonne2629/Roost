import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { colorForId, initialsFromName, useAuth, type Profile } from "@/lib/auth";
import { networkStatusService } from "@/lib/offline/use-network-status";
import { syncQueueManager } from "@/lib/offline/sync-queue.model";
import { saveOfflineStudySession } from "@/lib/offline/offline-sessions-cache";

import { studySessionsRepository as ssRepo, type StudySessionRow } from "@/lib/repositories/study-sessions.repository";
import { calculateIndividualStreak, calculateTeamStreak, calculateTodayFocusSeconds } from "@/lib/analytics-engine";
import { cleanActivityDisplayName, normalizeActivityKey } from "@/lib/activity-normalization";

export type LiveStatus = "studying" | "break" | "coding" | "reading" | "online" | "offline" | "paused";

export interface LiveSessionRow {
  user_id: string;
  status: string;
  subject: string;
  session_start: string | null;
  break_start: string | null;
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
  updateMine: (patch: Partial<Omit<LiveSessionRow, "user_id" | "updated_at">>) => Promise<void>;
  logStudySession: (payload: {
    subject: string;
    started_at: string;
    ended_at: string;
    focus_seconds: number;
    break_seconds: number;
    notes?: string | null;
    activity_id?: string | null;
  }) => Promise<void>;
}

const LiveCtx = createContext<Ctx | null>(null);

export function LiveSessionsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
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
      if (cancelled) return;
      if (p.data) setProfiles(p.data as unknown as Profile[]);
      if (s.data) setSessions(s.data as unknown as LiveSessionRow[]);
      if (ss.data) setStudySessions(ss.data as unknown as StudySessionRow[]);
      setReady(true);
    })();

    const channel = supabase
      .channel("hive-workspace")
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, (payload) => {
        setProfiles((prev) => applyChange(prev, payload, "id"));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "live_sessions" }, (payload) => {
        setSessions((prev) => applyChange(prev, payload, "user_id"));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "study_sessions" }, (payload) => {
        console.log("[STUDY_TIMER_TRACE] Step 14: Global Realtime event received for study_sessions", payload);
        setStudySessions((prev) => applyChange(prev, payload, "id"));
        supabase.from("live_sessions").select("*").then(({ data }) => {
          if (data) setSessions(data as unknown as LiveSessionRow[]);
        });
      })
      .subscribe();

    const unsubRepo = ssRepo.subscribe(() => {
      console.log("[STUDY_TIMER_TRACE] Step 13 -> Global repository listener fired in LiveSessionsProvider");
      Promise.all([
        supabase.from("live_sessions").select("*"),
        supabase.from("study_sessions").select("*"),
      ]).then(([s, ss]) => {
        if (s.data) setSessions(s.data as unknown as LiveSessionRow[]);
        if (ss.data) setStudySessions(ss.data as unknown as StudySessionRow[]);
      });
    });

    return () => {
      cancelled = true;
      unsubRepo();
      supabase.removeChannel(channel);
    };
  }, [user]);

  // Presence tracking
  useEffect(() => {
    if (!user) return;
    const channel = supabase.channel("hive-presence", {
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
      supabase.removeChannel(channel);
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

  const updateMine = useCallback(async (patch: Partial<Omit<LiveSessionRow, "user_id" | "updated_at">>) => {
    const id = meIdRef.current;
    if (!id) return;
    // Optimistically update local session state
    setSessions((prev) => {
      const idx = prev.findIndex((s) => s.user_id === id);
      if (idx === -1) return prev;
      const next = prev.slice();
      next[idx] = { ...next[idx], ...patch, updated_at: new Date().toISOString() };
      return next;
    });
    try {
      if (networkStatusService.isOnline) {
        await supabase.from("live_sessions").update(patch).eq("user_id", id);
      }
    } catch {
      // Offline fallback: state already updated locally
    }
  }, []);

  const logStudySession = useCallback(async (payload: {
    subject: string;
    started_at: string;
    ended_at: string;
    focus_seconds: number;
    break_seconds: number;
    notes?: string | null;
    activity_id?: string | null;
  }) => {
    console.log("[STUDY_TIMER_TRACE] Step 4: logStudySession() entered", payload);
    const id = meIdRef.current;
    if (!id) {
      console.warn("[STUDY_TIMER_TRACE] Step 4 ERROR: meIdRef.current is null");
      return;
    }
    const { activity_id, subject, ...rest } = payload;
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

    const sessionPayload = {
      user_id: id,
      subject: finalSubject || "Untagged",
      ...rest,
      activity_id: finalActivityId,
    };
    console.log("[STUDY_TIMER_TRACE] Step 5: Session payload constructed", sessionPayload);

    if (networkStatusService.isOnline) {
      console.log("[STUDY_TIMER_TRACE] Step 6: Calling studySessionsRepository.create()", sessionPayload);
      try {
        const createdRow = await ssRepo.create(sessionPayload);
        console.log("[STUDY_TIMER_TRACE] Step 6 SUCCESS: studySessionsRepository.create() returned", createdRow);
      } catch (err: any) {
        console.error("[STUDY_TIMER_TRACE] Step 6 EXCEPTION: studySessionsRepository.create() threw error!", err);
        throw err;
      }
      if (finalActivityId) {
        await supabase.from("study_activities").update({ last_used_at: new Date().toISOString() }).eq("id", finalActivityId);
      }
    } else {
      console.log("[STUDY_TIMER_TRACE] Step 6 (Offline Mode): Saving to offline cache & sync queue");
      const localId = `local-session-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
      const localSession = { id: localId, created_at: new Date().toISOString(), ...sessionPayload };

      saveOfflineStudySession(localSession);
      syncQueueManager.enqueue("study_session", "create", sessionPayload as Record<string, unknown>);
    }
  }, []);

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
      const online = onlineIds.has(p.id);
      const rawStatus = (s?.status ?? "offline") as LiveStatus;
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

  return (
    <LiveCtx.Provider value={{ members, me, session, ready, teamStreak, updateMine, logStudySession }}>
      {children}
    </LiveCtx.Provider>
  );
}

const FALLBACK_LIVE: Ctx = {
  members: [],
  me: null,
  session: null,
  ready: false,
  teamStreak: 0,
  updateMine: async () => {},
  logStudySession: async () => {},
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
