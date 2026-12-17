import { describe, expect, it } from "vitest";
import {
  getCooldownRemainingSec,
  isOldPasswordLocked,
  MAX_OLD_PW_ATTEMPTS,
  OLD_PW_LOCKOUT_MS,
  recordOldPasswordFailure,
  RESEND_COOLDOWN_SEC,
  RESET_SENT_MESSAGE,
  validatePassword,
} from "../password-flow";

describe("password flow state machine", () => {
  it("enforces min 8 characters consistently", () => {
    expect(validatePassword("1234567")).toContain("8");
    expect(validatePassword("12345678")).toBeNull();
  });

  it("locks out for short delay after 5 old-password failures", () => {
    const t0 = 1_000_000;
    let failures = 0;
    let lockedUntil: number | null = null;
    for (let i = 0; i < MAX_OLD_PW_ATTEMPTS - 1; i++) {
      const res = recordOldPasswordFailure(failures, t0);
      failures = res.failures;
      lockedUntil = res.lockedUntilMs;
      expect(lockedUntil).toBeNull();
      expect(isOldPasswordLocked(lockedUntil, t0)).toBe(false);
    }
    const fifth = recordOldPasswordFailure(failures, t0);
    expect(fifth.failures).toBe(5);
    expect(fifth.lockedUntilMs).toBe(t0 + OLD_PW_LOCKOUT_MS);
    expect(isOldPasswordLocked(fifth.lockedUntilMs, t0 + 1000)).toBe(true);
    expect(isOldPasswordLocked(fifth.lockedUntilMs, t0 + OLD_PW_LOCKOUT_MS)).toBe(false);
  });

  it("computes 60s resend cooldown and uses uniform reset message", () => {
    const sentAt = 500_000;
    expect(getCooldownRemainingSec(null, sentAt)).toBe(0);
    expect(getCooldownRemainingSec(sentAt, sentAt + 10_000)).toBe(RESEND_COOLDOWN_SEC - 10);
    expect(getCooldownRemainingSec(sentAt, sentAt + 60_000)).toBe(0);
    expect(RESET_SENT_MESSAGE).toBe("If this email is registered, a code was sent.");
  });
});
