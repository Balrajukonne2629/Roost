export const MIN_PASSWORD_LENGTH = 8;
export const RESEND_COOLDOWN_SEC = 60;
export const MAX_OLD_PW_ATTEMPTS = 5;
export const OLD_PW_LOCKOUT_MS = 15_000;
export const RESET_SENT_MESSAGE = "If this email is registered, a code was sent.";

export type ForgotStep = "email" | "otp" | "new_password";

export function validatePassword(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  }
  return null;
}

export function getCooldownRemainingSec(lastSentMs: number | null, nowMs: number): number {
  if (!lastSentMs) return 0;
  const elapsedSec = Math.floor((nowMs - lastSentMs) / 1000);
  return Math.max(0, RESEND_COOLDOWN_SEC - elapsedSec);
}

export function recordOldPasswordFailure(
  failures: number,
  nowMs: number
): { failures: number; lockedUntilMs: number | null } {
  const next = failures + 1;
  return {
    failures: next,
    lockedUntilMs: next >= MAX_OLD_PW_ATTEMPTS ? nowMs + OLD_PW_LOCKOUT_MS : null,
  };
}

export function isOldPasswordLocked(lockedUntilMs: number | null, nowMs: number): boolean {
  return lockedUntilMs !== null && nowMs < lockedUntilMs;
}
