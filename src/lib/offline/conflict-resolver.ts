/**
 * Generic Conflict Resolution Engine.
 *
 * Implements Last Modified Wins (LMW) strategy based on timestamp comparisons.
 * Maintains a persistent 50-entry conflict log for diagnostic inspection.
 * Uses getStorageAdapter() for platform independence across Web, iOS, and Android.
 */

import { getStorageAdapter } from "./platform-storage.adapter";

export interface ConflictLogEntry {
  id: string;
  entityType: string;
  entityId: string;
  localTimestamp: string;
  remoteTimestamp: string;
  resolutionApplied: "local_wins" | "remote_wins";
  detectionTime: string;
}

const CONFLICT_LOG_KEY = "roost_conflict_log";
const MAX_CONFLICT_ENTRIES = 50;

export function loadConflictLog(): ConflictLogEntry[] {
  try {
    const raw = getStorageAdapter().getItem(CONFLICT_LOG_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveConflictLog(entries: ConflictLogEntry[]): void {
  try {
    getStorageAdapter().setItem(CONFLICT_LOG_KEY, JSON.stringify(entries.slice(0, MAX_CONFLICT_ENTRIES)));
  } catch {
    // Ignore storage errors
  }
}

export function recordConflict(entry: Omit<ConflictLogEntry, "id" | "detectionTime">): ConflictLogEntry {
  const fullEntry: ConflictLogEntry = {
    id: `conflict-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
    detectionTime: new Date().toISOString(),
    ...entry,
  };

  try {
    const log = loadConflictLog();
    const updated = [fullEntry, ...log].slice(0, MAX_CONFLICT_ENTRIES);
    saveConflictLog(updated);
  } catch {
    // Ignore quota errors
  }

  return fullEntry;
}

export interface ConflictResolutionResult<T> {
  winner: T;
  wasConflict: boolean;
  resolution: "local_wins" | "remote_wins" | "no_conflict";
}

/**
 * Resolves conflict between a local record and a remote record using Last Modified Wins.
 */
export function resolveConflict<T extends { id?: string; updated_at?: string }>(
  entityType: string,
  localItem: T,
  remoteItem: T
): ConflictResolutionResult<T> {
  const localTime = localItem.updated_at ? new Date(localItem.updated_at).getTime() : 0;
  const remoteTime = remoteItem.updated_at ? new Date(remoteItem.updated_at).getTime() : 0;

  if (localTime === remoteTime) {
    return { winner: remoteItem, wasConflict: false, resolution: "no_conflict" };
  }

  const localWins = localTime > remoteTime;
  const resolution: "local_wins" | "remote_wins" = localWins ? "local_wins" : "remote_wins";

  recordConflict({
    entityType,
    entityId: String(localItem.id || remoteItem.id || "unknown"),
    localTimestamp: localItem.updated_at || "N/A",
    remoteTimestamp: remoteItem.updated_at || "N/A",
    resolutionApplied: resolution,
  });

  return {
    winner: localWins ? localItem : remoteItem,
    wasConflict: true,
    resolution,
  };
}
