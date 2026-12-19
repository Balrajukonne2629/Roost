import type { AuthChangeEvent, Session, User } from "@supabase/supabase-js";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { clearSignedUrlCache } from "@/hooks/use-team-profiles";
import { validatePassword } from "@/lib/password-flow";
import { getSupabase, isSupabaseConfigured, setAuthPersistenceMode } from "@/lib/supabase";

let lastAuthUserId: string | null = null;

export function handleAuthSessionChange(
  event: AuthChangeEvent,
  prevUserId: string | null,
  nextUserId: string | null,
  queryClient: QueryClient,
  clearSignedUrls: () => void = clearSignedUrlCache
): string | null {
  if (event === "SIGNED_OUT" || (prevUserId !== null && prevUserId !== nextUserId)) {
    queryClient.clear();
    clearSignedUrls();
  }
  return nextUserId;
}

export function useAuth() {
  const configured = isSupabaseConfigured();
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(configured);

  useEffect(() => {
    if (!configured) return;
    let active = true;
    const supabase = getSupabase();
    void supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        const nextUserId = data.session?.user?.id ?? null;
        lastAuthUserId = handleAuthSessionChange(
          "INITIAL_SESSION",
          lastAuthUserId,
          nextUserId,
          queryClient
        );
        setSession(data.session);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        console.error("getSession failed:", err);
        setSession(null);
        setLoading(false);
      });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, next) => {
      const nextUserId = next?.user?.id ?? null;
      lastAuthUserId = handleAuthSessionChange(event, lastAuthUserId, nextUserId, queryClient);
      setSession(next);
      setLoading(false);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [configured, queryClient]);

  async function signIn(email: string, password: string, rememberMe: boolean) {
    setAuthPersistenceMode(rememberMe);
    const { data, error } = await getSupabase().auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  }

  async function signUp(
    email: string,
    password: string,
    fullName: string,
    captchaToken?: string
  ) {
    const pwErr = validatePassword(password);
    if (pwErr) throw new Error(pwErr);
    setAuthPersistenceMode(true);
    const { data, error } = await getSupabase().auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName.trim() }, captchaToken },
    });
    if (error) throw error;
    return data;
  }

  async function verifySignupOtp(email: string, token: string) {
    const { data, error } = await getSupabase().auth.verifyOtp({
      email,
      token: token.trim(),
      type: "signup",
    });
    if (error) throw error;
    return data;
  }

  async function resendSignupOtp(email: string, captchaToken?: string) {
    const { error } = await getSupabase().auth.resend({
      type: "signup",
      email,
      options: { captchaToken },
    });
    if (error) throw error;
  }

  async function resetPassword(email: string, captchaToken?: string) {
    const { error } = await getSupabase().auth.resetPasswordForEmail(email, { captchaToken });
    if (error) throw error;
  }

  async function verifyRecoveryOtp(email: string, token: string) {
    const { data, error } = await getSupabase().auth.verifyOtp({
      email,
      token: token.trim(),
      type: "recovery",
    });
    if (error) throw error;
    return data;
  }

  async function completePasswordReset(newPassword: string) {
    const pwErr = validatePassword(newPassword);
    if (pwErr) throw new Error(pwErr);
    const supabase = getSupabase();
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
    await supabase.auth.signOut({ scope: "others" });
  }

  async function signOut() {
    const { error } = await getSupabase().auth.signOut();
    if (error) throw error;
    lastAuthUserId = handleAuthSessionChange("SIGNED_OUT", lastAuthUserId, null, queryClient);
  }

  async function changePassword(oldPassword: string, newPassword: string) {
    const pwErr = validatePassword(newPassword);
    if (pwErr) throw new Error(pwErr);
    const email = session?.user?.email;
    if (!email) throw new Error("Not signed in");

    const supabase = getSupabase();
    const { error: checkErr } = await supabase.auth.signInWithPassword({
      email,
      password: oldPassword,
    });
    if (checkErr) throw new Error("Old password incorrect");

    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
  }

  return {
    configured,
    session,
    user: (session?.user ?? null) as User | null,
    loading,
    signIn,
    signUp,
    verifySignupOtp,
    resendSignupOtp,
    resetPassword,
    verifyRecoveryOtp,
    completePasswordReset,
    changePassword,
    signOut,
  };
}
