import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { colorForId, initialsFromName, useAuth, type Profile } from "@/lib/auth";
import { studySessionsRepository } from "@/lib/repositories/study-sessions.repository";
import { networkStatusService } from "@/lib/offline/use-network-status";
import { syncQueueManager } from "@/lib/offline/sync-queue.model";
import { saveOfflineStudySession } from "@/lib/offline/offline-sessions-cache";

export type LiveStatus = "studying" | "break" | "coding" | "reading" | "online" | "offline";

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
}

interface Ctx {
  members: Member[];
  me: Member | null;
  session: LiveSessionRow | null;
  ready: boolean;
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
  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set());
  const [ready, setReady] = useState(false);
  const meIdRef = useRef<string | null>(null);

  useEffect(() => { meIdRef.current = user?.id ?? null; }, [user?.id]);

  // Fetch initial data + subscribe to postgres_changes
  useEffect(() => {
    if (!user) {
      setProfiles([]);
      setSessions([]);
      setReady(false);
      return;
    }
    let cancelled = false;
    (async () => {
      const [p, s] = await Promise.all([
        supabase.from("profiles").select("*"),
        supabase.from("live_sessions").select("*"),
      ]);
      if (cancelled) return;
      if (p.data) setProfiles(p.data as unknown as Profile[]);
      if (s.data) setSessions(s.data as unknown as LiveSessionRow[]);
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
      .subscribe();

    return () => {
      cancelled = true;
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
    await supabase.from("live_sessions").update(patch).eq("user_id", id);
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
    const id = meIdRef.current;
    if (!id) return;
    const { activity_id, ...rest } = payload;
    const sessionPayload = { user_id: id, ...rest, activity_id: activity_id ?? null };

    if (networkStatusService.isOnline) {
      // Online mode: Upload directly via Repository Layer
      await studySessionsRepository.create(sessionPayload);
      if (activity_id) {
        await supabase.from("study_activities").update({ last_used_at: new Date().toISOString() }).eq("id", activity_id);
      }
    } else {
      // Offline mode: Save locally & enqueue for background synchronization
      const localId = `local-session-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
      const localSession = { id: localId, created_at: new Date().toISOString(), ...sessionPayload };

      saveOfflineStudySession(localSession);
      syncQueueManager.enqueue("study_session", "create", sessionPayload as Record<string, unknown>);
    }
  }, []);

  const members = useMemo<Member[]>(() => {
    const byUser: Record<string, LiveSessionRow> = {};
    for (const s of sessions) byUser[s.user_id] = s;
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
        today_hours: Number(s?.today_hours ?? 0),
        streak: s?.streak ?? 0,
        online,
      };
    }).sort((a, b) => a.name.localeCompare(b.name));
  }, [profiles, sessions, onlineIds]);

  const me = members.find((m) => m.user_id === user?.id) ?? null;
  const session = user ? sessions.find((s) => s.user_id === user.id) ?? null : null;

  return (
    <LiveCtx.Provider value={{ members, me, session, ready, updateMine, logStudySession }}>
      {children}
    </LiveCtx.Provider>
  );
}

const FALLBACK_LIVE: Ctx = {
  members: [],
  me: null,
  session: null,
  ready: false,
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
