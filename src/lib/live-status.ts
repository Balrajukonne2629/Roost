import type { Database } from "./database.types";

export type LiveStatusRow = Database["public"]["Tables"]["live_status"]["Row"];
export type DbLiveState = LiveStatusRow["state"];
/** 'paused' is reserved in 0015_live_status.sql and not written by the client. */
export type ResolvedLiveState = "studying" | "break" | "away" | "offline";

export const AWAY_THRESHOLD_MS = 6 * 60 * 1000;
export const OFFLINE_THRESHOLD_MS = 30 * 60 * 1000;

export const LIVE_STATE_ORDER: Record<ResolvedLiveState, number> = {
  studying: 0,
  break: 1,
  away: 2,
  offline: 3,
};

export const LIVE_STATE_LABEL: Record<ResolvedLiveState, string> = {
  studying: "Studying",
  break: "On break",
  away: "Away",
  offline: "Offline",
};

/**
 * Resolves a live_status DB row into a display state using explicit `nowMs`.
 * Clamps negative clock skew (`updated_at > nowMs`) to 0ms age.
 */
export function resolveLiveState(
  row: Pick<LiveStatusRow, "state" | "updated_at">,
  nowMs: number
): ResolvedLiveState {
  if (row.state === "idle") return "offline";
  const updatedMs = new Date(row.updated_at).getTime();
  if (!Number.isFinite(updatedMs) || !Number.isFinite(nowMs)) return "offline";

  const ageMs = Math.max(0, nowMs - updatedMs);
  if (ageMs >= OFFLINE_THRESHOLD_MS) return "offline";
  if (ageMs >= AWAY_THRESHOLD_MS) return "away";
  return row.state === "break" ? "break" : "studying";
}

export function sortLiveStatusRows<T extends Pick<LiveStatusRow, "state" | "updated_at" | "state_since">>(
  rows: readonly T[],
  nowMs: number
): T[] {
  return [...rows].sort((a, b) => {
    const rankDiff =
      LIVE_STATE_ORDER[resolveLiveState(a, nowMs)] - LIVE_STATE_ORDER[resolveLiveState(b, nowMs)];
    if (rankDiff !== 0) return rankDiff;
    return new Date(b.state_since).getTime() - new Date(a.state_since).getTime();
  });
}

export function formatLiveElapsed(stateSinceIso: string, nowMs: number): string {
  const sinceMs = new Date(stateSinceIso).getTime();
  if (!Number.isFinite(sinceMs) || !Number.isFinite(nowMs)) return "0m";
  const totalSec = Math.max(0, Math.floor((nowMs - sinceMs) / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m`;
  return `${secs}s`;
}
