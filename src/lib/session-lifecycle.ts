/** Maximum focus seconds for a single session (6 hours). */
export const MAX_FOCUS_SECONDS = 21_600;

export function generateDeterministicSessionId(userId: string, sessionStart: string | number): string {
  const startMs = typeof sessionStart === "number" ? sessionStart : new Date(sessionStart).getTime();
  if (!userId || !Number.isFinite(startMs)) {
    throw new Error("Cannot generate deterministic session ID: invalid userId or sessionStart");
  }

  const seed = `roost:study_session:${userId}:${startMs}`;
  let h1 = 0xdeadbeef;
  let h2 = 0x41c64e6d;
  let h3 = 0x9b19b787;
  let h4 = 0x5a18a937;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
    h3 = Math.imul(h3 ^ ch, 2246822507);
    h4 = Math.imul(h4 ^ ch, 3266489909);
  }

  const toHex = (n: number) => (n >>> 0).toString(16).padStart(8, "0");
  const part1 = toHex(h1);
  const part2 = toHex(h2).substring(0, 4);
  const part3 = "5" + toHex(h2).substring(5, 8);
  const part4 =
    ((parseInt(toHex(h3).substring(0, 2), 16) & 0x3f) | 0x80).toString(16).padStart(2, "0") +
    toHex(h3).substring(2, 4);
  const part5 = toHex(h4) + toHex(h1).substring(0, 4);

  return `${part1}-${part2}-${part3}-${part4}-${part5}`.toLowerCase();
}

export function calcFocusSeconds(
  sessionStartMs: number,
  nowMs: number,
  accumulatedBreakSec: number,
  activeBreakStartMs: number,
  capSeconds = MAX_FOCUS_SECONDS
): number {
  if (!Number.isFinite(sessionStartMs) || !Number.isFinite(nowMs) || sessionStartMs <= 0 || sessionStartMs > nowMs) {
    return 0;
  }
  const safeAccBreak =
    Number.isFinite(accumulatedBreakSec) && accumulatedBreakSec > 0 ? accumulatedBreakSec : 0;
  const safeActiveBreak =
    Number.isFinite(activeBreakStartMs) && activeBreakStartMs > 0 && activeBreakStartMs <= nowMs
      ? Math.max(0, Math.floor((nowMs - activeBreakStartMs) / 1000))
      : 0;

  const totalSec = Math.floor((nowMs - sessionStartMs) / 1000);
  const focusSec = Math.max(0, totalSec - safeAccBreak - safeActiveBreak);
  return Math.min(focusSec, capSeconds);
}

export function isSessionExpired(
  sessionStartMs: number,
  nowMs: number,
  accumulatedBreakSec: number,
  activeBreakStartMs: number
): boolean {
  return (
    calcFocusSeconds(sessionStartMs, nowMs, accumulatedBreakSec, activeBreakStartMs) >=
    MAX_FOCUS_SECONDS
  );
}

export interface ManualSessionInput {
  subject: string;
  started_at: string;
  ended_at: string;
  break_seconds?: number;
}

export type SessionValidationResult =
  | { valid: true; focus_seconds: number; break_seconds: number }
  | { valid: false; error: string };

export function validateManualSessionInput(
  input: ManualSessionInput,
  nowMs: number
): SessionValidationResult {
  if (!input.subject || !input.subject.trim()) {
    return { valid: false, error: "Subject is required." };
  }
  const startMs = new Date(input.started_at).getTime();
  const endMs = new Date(input.ended_at).getTime();

  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
    return { valid: false, error: "Valid start and end dates/times are required." };
  }
  if (startMs >= endMs) {
    return { valid: false, error: "End time must be after start time." };
  }
  if (endMs > nowMs + 60_000) {
    return { valid: false, error: "Session cannot end in the future." };
  }
  const breakSec = Math.max(0, Math.floor(input.break_seconds ?? 0));
  const elapsedSec = Math.floor((endMs - startMs) / 1000);
  const netFocusSec = elapsedSec - breakSec;

  if (netFocusSec <= 0) {
    return {
      valid: false,
      error: "Focus duration must be greater than zero minutes after subtracting breaks.",
    };
  }
  if (netFocusSec > MAX_FOCUS_SECONDS) {
    return {
      valid: false,
      error:
        "A single study session cannot exceed 6 hours of focus time. Please split your study time into multiple session entries.",
    };
  }

  return { valid: true, focus_seconds: netFocusSec, break_seconds: breakSec };
}
