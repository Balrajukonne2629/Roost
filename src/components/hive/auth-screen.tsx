import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

type Mode = "signin" | "signup" | "forgot" | "reset" | "verify-sent";

export function AuthScreen() {
  const { signIn, signUp, resetPasswordRequest, updatePassword } = useAuth();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);

  // Detect password-recovery flow from URL hash (Supabase sends #access_token=...&type=recovery)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const applyHash = () => {
      const hash = window.location.hash;
      if (hash.includes("type=recovery") || hash === "#reset") {
        setMode("reset");
      }
    };
    applyHash();
    // Supabase updates session from hash automatically via detectSessionInUrl
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setMode("reset");
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "signin") {
        await signIn(email, password, remember);
        toast.success("Welcome back");
      } else if (mode === "signup") {
        const { needsVerification } = await signUp(email, password, fullName);
        if (needsVerification) {
          setMode("verify-sent");
        } else {
          toast.success("Account created");
        }
      } else if (mode === "forgot") {
        await resetPasswordRequest(email);
        toast.success("Reset link sent — check your inbox");
        setMode("signin");
      } else if (mode === "reset") {
        await updatePassword(password);
        toast.success("Password updated");
        if (typeof window !== "undefined") window.location.hash = "";
        setMode("signin");
      }
    } catch (err: any) {
      toast.error(err?.message ?? "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-[380px]"
      >
        <div className="mb-6 flex items-center gap-2">
          <div className="w-7 h-7 rounded-md bg-primary/15 border border-primary/25 grid place-items-center text-primary text-[13px] font-semibold">R</div>
          <div>
            <div className="text-[13px] font-semibold tracking-tight">Roost</div>
            <div className="text-[11px] text-muted-foreground">A calm, private academic workspace</div>
          </div>
        </div>

        <div className="hive-card p-5">
          <div className="text-[13px] font-medium">{titleFor(mode)}</div>
          <div className="text-[11.5px] text-muted-foreground mt-0.5">{subtitleFor(mode)}</div>

          {mode === "verify-sent" ? (
            <div className="mt-5 space-y-3 text-[12.5px] text-muted-foreground">
              <p>We sent a verification link to <span className="text-foreground">{email}</span>. Click it to activate your account, then sign in.</p>
              <Button variant="secondary" size="sm" className="h-8" onClick={() => setMode("signin")}>Back to sign in</Button>
            </div>
          ) : (
            <form className="mt-4 space-y-3" onSubmit={submit}>
              {mode === "signup" && (
                <Field label="Full name">
                  <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required autoFocus className="h-9 text-[13px]" placeholder="Ada Lovelace" />
                </Field>
              )}
              {(mode === "signin" || mode === "signup" || mode === "forgot") && (
                <Field label="Email">
                  <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="h-9 text-[13px]" placeholder="you@college.edu" autoFocus={mode !== "signup"} />
                </Field>
              )}
              {(mode === "signin" || mode === "signup" || mode === "reset") && (
                <Field label={mode === "reset" ? "New password" : "Password"}>
                  <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} className="h-9 text-[13px]" placeholder="At least 8 characters" autoFocus={mode === "reset"} />
                </Field>
              )}

              {mode === "signin" && (
                <div className="flex items-center justify-between pt-0.5">
                  <label className="flex items-center gap-1.5 text-[12px] text-muted-foreground cursor-pointer">
                    <Checkbox checked={remember} onCheckedChange={(v) => setRemember(v === true)} className="h-3.5 w-3.5" />
                    Remember me
                  </label>
                  <button type="button" onClick={() => setMode("forgot")} className="text-[12px] text-primary hover:underline">Forgot password?</button>
                </div>
              )}

              <Button type="submit" size="sm" className="w-full h-9 mt-1" disabled={busy}>
                {busy ? "Please wait…" : primaryLabel(mode)}
              </Button>

              <div className="text-[12px] text-muted-foreground text-center pt-1">
                {mode === "signin" && (
                  <>New to Roost? <button type="button" onClick={() => setMode("signup")} className="text-primary hover:underline">Create an account</button></>
                )}
                {mode === "signup" && (
                  <>Already have an account? <button type="button" onClick={() => setMode("signin")} className="text-primary hover:underline">Sign in</button></>
                )}
                {mode === "forgot" && (
                  <button type="button" onClick={() => setMode("signin")} className="text-primary hover:underline">Back to sign in</button>
                )}
                {mode === "reset" && (
                  <button type="button" onClick={() => setMode("signin")} className="text-primary hover:underline">Back to sign in</button>
                )}
              </div>
            </form>
          )}
        </div>

        <div className="text-[11px] text-muted-foreground text-center mt-4">
          Private workspace for 2–5 students. Sign up to appear in your team.
        </div>
      </motion.div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-[11.5px] text-muted-foreground font-normal">{label}</Label>
      {children}
    </div>
  );
}

function titleFor(m: Mode) {
  return { signin: "Sign in", signup: "Create account", forgot: "Reset password", reset: "Set new password", "verify-sent": "Verify your email" }[m];
}
function subtitleFor(m: Mode) {
  return {
    signin: "Continue to your workspace",
    signup: "Join or start a study group of up to five",
    forgot: "We'll email you a reset link",
    reset: "Pick a new password to continue",
    "verify-sent": "One more step",
  }[m];
}
function primaryLabel(m: Mode) {
  return { signin: "Sign in", signup: "Create account", forgot: "Send reset link", reset: "Update password", "verify-sent": "" }[m];
}
