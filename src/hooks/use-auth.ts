import type { Session, User } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { validatePassword } from "@/lib/password-flow";
import { getSupabase, isSupabaseConfigured, setAuthPersistenceMode } from "@/lib/supabase";

export function useAuth() {
  const configured = isSupabaseConfigured();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(configured);

  useEffect(() => {
    if (!configured) return;
    const supabase = getSupabase();
    void supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setLoading(false);
    });
    return () => subscription.unsubscribe();
  }, [configured]);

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
