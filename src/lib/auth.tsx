import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export interface Profile {
  id: string;
  full_name: string;
  department: string;
  semester: string;
  about: string;
  skills: string[];
  interests: string[];
  avatar_url: string | null;
  daily_goal_hours: number;
  weekly_goal_hours: number;
  timezone: string | null;
}

interface AuthCtx {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  signIn: (email: string, password: string, remember: boolean) => Promise<void>;
  signUp: (email: string, password: string, fullName: string) => Promise<{ needsVerification: boolean }>;
  signOut: () => Promise<void>;
  resetPasswordRequest: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);
const REMEMBER_KEY = "hive-remember";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const unloadHandler = useRef<((e: BeforeUnloadEvent) => void) | null>(null);

  const setupUnloadSignOut = useCallback(() => {
    if (typeof window === "undefined") return;
    if (unloadHandler.current) window.removeEventListener("beforeunload", unloadHandler.current);
    const remember = localStorage.getItem(REMEMBER_KEY);
    if (remember === "0") {
      const handler = () => { void supabase.auth.signOut(); };
      unloadHandler.current = handler;
      window.addEventListener("beforeunload", handler);
    } else {
      unloadHandler.current = null;
    }
  }, []);

  const loadProfile = useCallback(async (userId: string) => {
    const { data } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
    if (data) {
      const p = data as unknown as Profile;
      setProfile(p);
      // v4.1: auto-detect and persist IANA timezone once when authenticated profile has no timezone
      if (!p.timezone) {
        const sessionFlag = `roost_tz_persisted_${userId}`;
        if (typeof window !== "undefined" && !sessionStorage.getItem(sessionFlag)) {
          sessionStorage.setItem(sessionFlag, "1");
          try {
            const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
            if (detected) {
              supabase
                .from("profiles")
                .update({ timezone: detected })
                .eq("id", userId)
                .then(({ error }) => {
                  if (!error) {
                    setProfile((prev) => (prev ? { ...prev, timezone: detected } : prev));
                  }
                });
            }
          } catch {
            // Ignore in non-standard environments
          }
        }
      }
    } else {
      setProfile(null);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    const isDemo = typeof window !== "undefined" && localStorage.getItem("roost_demo_auth") === "1";
    if (isDemo) {
      const demoUser = {
        id: "11111111-1111-4111-8111-111111111111",
        aud: "authenticated",
        role: "authenticated",
        email: "balraju@roost.academic",
        app_metadata: {},
        user_metadata: { full_name: "Balraju" },
        created_at: "2026-08-01T00:00:00.000Z",
      };
      setSession({
        access_token: "demo",
        token_type: "bearer",
        expires_in: 3600,
        refresh_token: "demo",
        user: demoUser,
      } as any);
      setProfile({
        id: "11111111-1111-4111-8111-111111111111",
        full_name: "Balraju",
        department: "Computer Science",
        semester: "6th Semester",
        about: "Gate CS Aspirant",
        skills: ["Algorithms", "OS", "DBMS"],
        interests: ["Competitive Programming"],
        avatar_url: null,
        daily_goal_hours: 4,
        weekly_goal_hours: 28,
        timezone: "Asia/Kolkata",
      });
      setLoading(false);
      return;
    }

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      if (data.session?.user) await loadProfile(data.session.user.id);
      setLoading(false);
      setupUnloadSignOut();
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (s?.user) {
        void loadProfile(s.user.id);
      } else {
        setProfile(null);
      }
      if (event === "SIGNED_IN" || event === "SIGNED_OUT") setupUnloadSignOut();
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile, setupUnloadSignOut]);

  const signIn = useCallback(async (email: string, password: string, remember: boolean) => {
    if (typeof window !== "undefined") {
      localStorage.setItem(REMEMBER_KEY, remember ? "1" : "0");
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    setupUnloadSignOut();
  }, [setupUnloadSignOut]);

  const signUp = useCallback(async (email: string, password: string, fullName: string) => {
    const redirectTo = typeof window !== "undefined" ? window.location.origin : undefined;
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: redirectTo, data: { full_name: fullName } },
    });
    if (error) throw error;
    return { needsVerification: !data.session };
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setProfile(null);
  }, []);

  const resetPasswordRequest = useCallback(async (email: string) => {
    const redirectTo = typeof window !== "undefined" ? `${window.location.origin}/#reset` : undefined;
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) throw error;
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
  }, []);

  const refreshProfile = useCallback(async () => {
    if (session?.user) await loadProfile(session.user.id);
  }, [session?.user, loadProfile]);

  const value = useMemo<AuthCtx>(() => ({
    session,
    user: session?.user ?? null,
    profile,
    loading,
    signIn,
    signUp,
    signOut,
    resetPasswordRequest,
    updatePassword,
    refreshProfile,
  }), [session, profile, loading, signIn, signUp, signOut, resetPasswordRequest, updatePassword, refreshProfile]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

const FALLBACK_AUTH: AuthCtx = {
  session: null,
  user: null,
  profile: null,
  loading: true,
  signIn: async () => ({ error: "AuthProvider not mounted" } as any),
  signUp: async () => ({ needsVerification: false, error: "AuthProvider not mounted" } as any),
  signOut: async () => {},
  resetPasswordRequest: async () => ({ error: "AuthProvider not mounted" } as any),
  updatePassword: async () => ({ error: "AuthProvider not mounted" } as any),
  refreshProfile: async () => {},
};

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) {
    if (import.meta.env.DEV) console.warn("useAuth called outside AuthProvider — using fallback (likely HMR).");
    return FALLBACK_AUTH;
  }
  return c;
}

// Helpers used across the workspace
export function initialsFromName(name: string): string {
  const t = name.trim();
  if (!t) return "?";
  const parts = t.split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() ?? "").join("") || t[0].toUpperCase();
}

export function colorForId(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  const hue = h % 360;
  return `oklch(0.72 0.14 ${hue})`;
}
