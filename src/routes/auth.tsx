import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { TurnstileBox } from "@/components/turnstile-box";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/use-auth";
import {
  type ForgotStep,
  getCooldownRemainingSec,
  MIN_PASSWORD_LENGTH,
  RESET_SENT_MESSAGE,
} from "@/lib/password-flow";

const CAPTCHA_ENABLED = Boolean(import.meta.env.VITE_CAPTCHA_SITE_KEY);

export const Route = createFileRoute("/auth")({
  component: AuthPage,
});

function AuthPage() {
  const {
    signIn,
    signUp,
    verifySignupOtp,
    resendSignupOtp,
    resetPassword,
    verifyRecoveryOtp,
    completePasswordReset,
    configured,
  } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [busy, setBusy] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | undefined>(undefined);

  // Signup OTP state
  const [signupOtpPending, setSignupOtpPending] = useState(false);
  const [signupOtp, setSignupOtp] = useState("");
  const [signupSentAt, setSignupSentAt] = useState<number | null>(null);

  // Forgot password 3-step OTP state
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotStep, setForgotStep] = useState<ForgotStep>("email");
  const [forgotOtp, setForgotOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [forgotSentAt, setForgotSentAt] = useState<number | null>(null);

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const signupCooldown = getCooldownRemainingSec(signupSentAt, nowMs);
  const forgotCooldown = getCooldownRemainingSec(forgotSentAt, nowMs);

  async function onSignIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await signIn(email.trim(), password, rememberMe);
      toast.success("Signed in");
      void navigate({ to: "/" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setBusy(false);
    }
  }

  async function onSignUp(e: React.FormEvent) {
    e.preventDefault();
    if (CAPTCHA_ENABLED && !captchaToken) {
      toast.error("Complete the CAPTCHA first");
      return;
    }
    setBusy(true);
    try {
      const data = await signUp(email.trim(), password, fullName, captchaToken);
      if (data.session) {
        toast.success("Account created");
        void navigate({ to: "/" });
      } else {
        setSignupOtpPending(true);
        setSignupSentAt(Date.now());
        toast.info("Enter the 6-digit code sent to your email");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Sign up failed");
    } finally {
      setBusy(false);
    }
  }

  async function onVerifySignupOtp(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await verifySignupOtp(email.trim(), signupOtp);
      toast.success("Email verified");
      void navigate({ to: "/" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Invalid code");
    } finally {
      setBusy(false);
    }
  }

  async function onSendForgotCode(e?: React.FormEvent) {
    e?.preventDefault();
    if (!email.trim()) {
      toast.error("Enter your email first");
      return;
    }
    if (CAPTCHA_ENABLED && !captchaToken) {
      toast.error("Complete the CAPTCHA first");
      return;
    }
    setBusy(true);
    try {
      await resetPassword(email.trim(), captchaToken).catch(() => {});
      setForgotStep("otp");
      setForgotSentAt(Date.now());
      toast.info(RESET_SENT_MESSAGE);
    } finally {
      setBusy(false);
    }
  }

  async function onVerifyRecoveryOtp(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await verifyRecoveryOtp(email.trim(), forgotOtp);
      setForgotStep("new_password");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Invalid or expired code");
    } finally {
      setBusy(false);
    }
  }

  async function onCompleteReset(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await completePasswordReset(newPassword);
      toast.success("Password updated");
      setForgotMode(false);
      setForgotStep("email");
      setForgotOtp("");
      setNewPassword("");
      void navigate({ to: "/" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update password");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="page-heading">Roost</h1>
      {!configured && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          Missing <code>VITE_SUPABASE_ANON_KEY</code> in <code>.env</code>.
        </div>
      )}
      <div className="rounded-xl border border-border bg-card p-5">
        {forgotMode ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Reset password</h2>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setForgotMode(false);
                  setForgotStep("email");
                }}
              >
                Back to sign in
              </Button>
            </div>

            {forgotStep === "email" && (
              <form onSubmit={onSendForgotCode} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="fp-email">Email</Label>
                  <Input
                    id="fp-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <TurnstileBox onToken={setCaptchaToken} />
                <Button type="submit" className="w-full" disabled={busy}>
                  Send 6-digit code
                </Button>
              </form>
            )}

            {forgotStep === "otp" && (
              <form onSubmit={onVerifyRecoveryOtp} className="space-y-4">
                <p className="text-xs text-muted-foreground">{RESET_SENT_MESSAGE}</p>
                <div className="space-y-1.5">
                  <Label htmlFor="fp-otp">6-digit code</Label>
                  <Input
                    id="fp-otp"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                    value={forgotOtp}
                    onChange={(e) => setForgotOtp(e.target.value)}
                  />
                </div>
                <div className="flex gap-2">
                  <Button type="submit" className="flex-1" disabled={busy}>
                    Verify code
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy || forgotCooldown > 0}
                    onClick={() => void onSendForgotCode()}
                  >
                    {forgotCooldown > 0 ? `Resend (${forgotCooldown}s)` : "Resend"}
                  </Button>
                </div>
              </form>
            )}

            {forgotStep === "new_password" && (
              <form onSubmit={onCompleteReset} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="fp-new-pw">New password (min {MIN_PASSWORD_LENGTH} chars)</Label>
                  <Input
                    id="fp-new-pw"
                    type="password"
                    minLength={MIN_PASSWORD_LENGTH}
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                </div>
                <Button type="submit" className="w-full" disabled={busy}>
                  Set new password
                </Button>
              </form>
            )}
          </div>
        ) : (
          <Tabs defaultValue="signin">
            <TabsList className="w-full">
              <TabsTrigger value="signin" className="flex-1">
                Sign in
              </TabsTrigger>
              <TabsTrigger value="signup" className="flex-1">
                Sign up
              </TabsTrigger>
            </TabsList>

            <TabsContent value="signin">
              <form onSubmit={onSignIn} className="mt-4 space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="in-email">Email</Label>
                  <Input
                    id="in-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="in-pass">Password</Label>
                  <Input
                    id="in-pass"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={rememberMe}
                    onCheckedChange={(v) => setRememberMe(v === true)}
                  />
                  <span>Remember me on this device</span>
                </label>
                <div className="flex flex-col gap-2">
                  <Button type="submit" disabled={busy}>
                    Sign in
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setForgotMode(true);
                      setForgotStep("email");
                    }}
                    disabled={busy}
                  >
                    Forgot password?
                  </Button>
                </div>
              </form>
            </TabsContent>

            <TabsContent value="signup">
              {signupOtpPending ? (
                <form onSubmit={onVerifySignupOtp} className="mt-4 space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="up-otp">6-digit verification code</Label>
                    <Input
                      id="up-otp"
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      required
                      value={signupOtp}
                      onChange={(e) => setSignupOtp(e.target.value)}
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button type="submit" className="flex-1" disabled={busy}>
                      Verify code
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy || signupCooldown > 0}
                      onClick={() =>
                        void resendSignupOtp(email.trim(), captchaToken)
                          .then(() => {
                            setSignupSentAt(Date.now());
                            toast.info("Code resent");
                          })
                          .catch((err) => toast.error(err.message))
                      }
                    >
                      {signupCooldown > 0 ? `Resend (${signupCooldown}s)` : "Resend"}
                    </Button>
                  </div>
                </form>
              ) : (
                <form onSubmit={onSignUp} className="mt-4 space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="up-name">Full name</Label>
                    <Input
                      id="up-name"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="up-email">Email</Label>
                    <Input
                      id="up-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="up-pass">Password (min {MIN_PASSWORD_LENGTH} chars)</Label>
                    <Input
                      id="up-pass"
                      type="password"
                      minLength={MIN_PASSWORD_LENGTH}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </div>
                  <TurnstileBox onToken={setCaptchaToken} />
                  <Button type="submit" className="w-full" disabled={busy}>
                    Create account
                  </Button>
                </form>
              )}
            </TabsContent>
          </Tabs>
        )}
      </div>
    </div>
  );
}
