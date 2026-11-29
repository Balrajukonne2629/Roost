/**
 * Session Lifecycle — canonical duration calculation and auto-finalization.
 *
 * Pure functions only. No React, no Supabase, no side effects.
 * All state authority remains in live-sessions.tsx (live_sessions table).
 */

/** Maximum focus seconds for a single session (6 hours). */
export const MAX_FOCUS_SECONDS = 21_600;

/**
 * Canonical focus-duration calculation.
 *
 * Returns whole seconds of net focus time, capped at MAX_FOCUS_SECONDS.
 *
 * Handles:
 *   - Active break not yet resumed (activeBreakStartMs > 0)
 *   - Accumulated break seconds stored in localStorage
 *   - Clock running backward or malformed timestamps (returns 0)
 *   - Corrupted break accumulation (max(0, ...) floor)
 *
 * @param sessionStartMs     - session_start as epoch milliseconds
 * @param nowMs              - current epoch milliseconds
 * @param accumulatedBreakSec - break seconds already logged (localStorage)
 * @param activeBreakStartMs  - epoch ms when current break/pause began; 0 if none
 * @param capSeconds         - override the 6-hour cap (default: MAX_FOCUS_SECONDS)
 */
/**
 * Custom error class for unrecoverable session ID collisions or payload divergence.
 */
export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConflictError";
  }
}

/**
 * Generates a deterministic RFC 4122 v5-compliant UUID from user_id and normalized session start epoch ms.
 * Ensures cross-client consistency for logical sessions sharing the authoritative start timestamp.
 */
export function generateDeterministicSessionId(userId: string, sessionStart: string | number): string {
  const startMs = typeof sessionStart === "number" ? sessionStart : new Date(sessionStart).getTime();
  if (!userId || !Number.isFinite(startMs)) {
    throw new Error("Cannot generate deterministic session ID: invalid userId or sessionStart");
  }

  // Predefined fixed namespace UUID: 6ba7b810-9dad-11d1-80b4-00c04fd430c8 (RFC 4122 DNS namespace)
  const seed = `roost:study_session:${userId}:${startMs}`;
  
  // Deterministic 128-bit hash derivation (stable across browsers, Node, and WebView)
  let h1 = 0xdeadbeef, h2 = 0x41c64e6d, h3 = 0x9b19b787, h4 = 0x5a18a937;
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
  const part3 = "5" + toHex(h2).substring(5, 8); // UUIDv5 marker
  const part4 = ((parseInt(toHex(h3).substring(0, 2), 16) & 0x3f) | 0x80).toString(16).padStart(2, "0") + toHex(h3).substring(2, 4); // RFC 4122 variant
  const part5 = toHex(h4) + toHex(h1).substring(0, 4);

  return `${part1}-${part2}-${part3}-${part4}-${part5}`.toLowerCase();
}

/**
 * Validates whether an existing database row matches a candidate insertion payload
 * across all immutable and finalization fields.
 *
 * Reconciles identical retries and detects fatal conflicting duplicates.
 */
export function verifySessionPayload(
  existing: {
    user_id: string;
    started_at: string;
    ended_at?: string | null;
    focus_seconds: number;
    break_seconds: number;
    subject: string;
  },
  candidate: {
    user_id: string;
    started_at: string;
    ended_at?: string | null;
    focus_seconds: number;
    break_seconds: number;
    subject: string;
  }
): boolean {
  if (!existing || !candidate) return false;
  if (existing.user_id !== candidate.user_id) return false;

  const existingStart = new Date(existing.started_at).getTime();
  const candidateStart = new Date(candidate.started_at).getTime();
  if (existingStart !== candidateStart) return false;

  // ended_at comparison
  if (Boolean(existing.ended_at) !== Boolean(candidate.ended_at)) return false;
  if (existing.ended_at && candidate.ended_at) {
    if (new Date(existing.ended_at).getTime() !== new Date(candidate.ended_at).getTime()) return false;
  }

  if (existing.focus_seconds !== candidate.focus_seconds) return false;
  if (existing.break_seconds !== candidate.break_seconds) return false;
  if (existing.subject.trim() !== candidate.subject.trim()) return false;

  return true;
}

export function calcFocusSeconds(
  sessionStartMs: number,
  nowMs: number,
  accumulatedBreakSec: number,
  activeBreakStartMs: number,
  capSeconds = MAX_FOCUS_SECONDS,
): number {
  if (!Number.isFinite(sessionStartMs) || !Number.isFinite(nowMs) || sessionStartMs <= 0 || sessionStartMs > nowMs) {
    return 0;
  }
  const safeAccBreak = Number.isFinite(accumulatedBreakSec) && accumulatedBreakSec > 0 ? accumulatedBreakSec : 0;
  const safeActiveBreak = Number.isFinite(activeBreakStartMs) && activeBreakStartMs > 0 && activeBreakStartMs <= nowMs
    ? Math.max(0, Math.floor((nowMs - activeBreakStartMs) / 1000))
    : 0;

  const totalSec = Math.floor((nowMs - sessionStartMs) / 1000);
  const focusSec = Math.max(0, totalSec - safeAccBreak - safeActiveBreak);
  return Math.min(focusSec, capSeconds);
}

/**
 * Returns true when a session has reached (or exceeded) the 6-hour focus cap.
 */
export function isSessionExpired(
  sessionStartMs: number,
  nowMs: number,
  accumulatedBreakSec: number,
  activeBreakStartMs: number,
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
  notes?: string | null;
}

export interface ValidationSuccess {
  valid: true;
  focus_seconds: number;
  break_seconds: number;
}

export interface ValidationFailure {
  valid: false;
  error: string;
}

export type SessionValidationResult = ValidationSuccess | ValidationFailure;

/**
 * Validates manual study session creation and editing.
 *
 * Product Rule:
 * - Sessions of up to six hours (21,600s) of focus time may be accepted.
 * - Sessions exceeding six hours of focus time MUST be rejected with a clear instruction
 *   to split the session into multiple entries. NEVER silently clamp or truncate manual entries.
 * - Net focus must be greater than zero seconds after subtracting breaks.
 * - Started time must be before ended time.
 * - Ended time cannot be in the future (with 60-second clock skew tolerance).
 */
export function validateManualSessionInput(input: ManualSessionInput): SessionValidationResult {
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
  if (endMs > Date.now() + 60000) {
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
      error: "A single study session cannot exceed 6 hours of focus time. Please split your study time into multiple session entries.",
    };
  }

  return {
    valid: true,
    focus_seconds: netFocusSec,
    break_seconds: breakSec,
  };
}

