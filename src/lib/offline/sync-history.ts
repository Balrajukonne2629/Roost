/**
 * Sync History & Event Logging Subsystem.
 * Isolated to prevent circular dependencies between SyncEngine and SyncCenter.
 */

import { getStorageAdapter } from "./platform-storage.adapter";

export interface SyncLogEvent {
  id: string;
  timestamp: string;
  entity: string;
  operation: string;
  result: "success" | "failed";
  errorMessage?: string;
  durationMs?: number;
}

const HISTORY_KEY = "roost_sync_history";
const MAX_HISTORY = 50;

export function loadSyncHistory(): SyncLogEvent[] {
  try {
    const raw = getStorageAdapter().getItem(HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveSyncHistory(events: SyncLogEvent[]): void {
  try {
    getStorageAdapter().setItem(HISTORY_KEY, JSON.stringify(events.slice(0, MAX_HISTORY)));
  } catch {
    // Ignore storage errors
  }
}

export function recordSyncEvent(event: Omit<SyncLogEvent, "id">): SyncLogEvent {
  const fullEvent: SyncLogEvent = {
    id: `synclog-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
    ...event,
  };

  try {
    const history = loadSyncHistory();
    const updated = [fullEvent, ...history].slice(0, MAX_HISTORY);
    saveSyncHistory(updated);
  } catch {
    // Ignore quota errors
  }

  return fullEvent;
}
