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
export function calcFocusSeconds(
  sessionStartMs: number,
  nowMs: number,
  accumulatedBreakSec: number,
  activeBreakStartMs: number,
  capSeconds = MAX_FOCUS_SECONDS,
): number {
  if (!sessionStartMs || sessionStartMs > nowMs) return 0;
  const currentBreakSec =
    activeBreakStartMs > 0
      ? Math.max(0, Math.floor((nowMs - activeBreakStartMs) / 1000))
      : 0;
  const totalSec = Math.floor((nowMs - sessionStartMs) / 1000);
  const focusSec = Math.max(0, totalSec - accumulatedBreakSec - currentBreakSec);
  return Math.min(focusSec, capSeconds);
}

/**
 * Returns true when a session has reached (or exceeded) the 6-hour focus cap.
 *
 * Use this as the trigger for auto-finalization; do NOT use it as a guard
 * inside the persistence path (the cap is already applied by calcFocusSeconds).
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
