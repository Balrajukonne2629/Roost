/**
 * Sync Center Service & Hook.
 *
 * Provides central tracking for synchronization state, entity breakdowns, progress,
 * manual controls, conflict logs, and diagnostics. Retains the last 50 sync log events.
 */

import { useEffect, useState } from "react";
import { getStorageAdapter } from "./platform-storage.adapter";
import { networkStatusService } from "./use-network-status";
import { syncQueueManager } from "./sync-queue.model";
import { syncEngine } from "./sync-engine";
import { loadConflictLog, type ConflictLogEntry } from "./conflict-resolver";
import {
  type SyncLogEvent,
  loadSyncHistory,
  saveSyncHistory,
  recordSyncEvent,
} from "./sync-history";

export type { SyncLogEvent };
export { loadSyncHistory, saveSyncHistory, recordSyncEvent };

export interface SyncCenterSnapshot {
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  pendingByEntity: Record<string, number>;
  lastSyncTime: string | null;
  failedCount: number;
  syncProgress: number;
  currentEntityBeingSynced: string | null;
  processedItems: number;
  totalItems: number;
  failedItems: number;
  successfulItems: number;

  // Diagnostics metrics
  totalSyncOperations: number;
  successfulOperations: number;
  failedOperations: number;
  conflictsDetected: number;
  averageSyncDuration: number;
  lastSyncDuration: number;
}

export class SyncCenterService {
  private listeners: Set<() => void> = new Set();

  constructor() {
    if (typeof window !== "undefined") {
      networkStatusService?.subscribe?.(() => this.notify());
      syncEngine?.subscribe?.(() => this.notify());
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    this.listeners.forEach((fn) => fn());
  }

  public getSnapshot(): SyncCenterSnapshot {
    const pendingItems = syncQueueManager.getPendingItems();
    const allQueueItems = syncQueueManager.getAllItems();
    const history = loadSyncHistory();
    const conflictLog = loadConflictLog();

    const pendingByEntity: Record<string, number> = {};
    pendingItems.forEach((item) => {
      pendingByEntity[item.entityType] = (pendingByEntity[item.entityType] || 0) + 1;
    });

    const totalQueueCount = allQueueItems.length;
    const syncedCount = allQueueItems.filter((i) => i.synced).length;
    const syncProgress = totalQueueCount === 0 ? 100 : Math.round((syncedCount / totalQueueCount) * 100);

    const totalSyncOperations = history.length;
    const successfulOperations = history.filter((h) => h.result === "success").length;
    const failedOperations = history.filter((h) => h.result === "failed").length;

    const durations = history.map((h) => h.durationMs).filter((d): d is number => typeof d === "number");
    const averageSyncDuration =
      durations.length > 0 ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0;

    return {
      isOnline: networkStatusService.isOnline,
      isSyncing: syncEngine.isSyncing,
      pendingCount: pendingItems.length,
      pendingByEntity,
      lastSyncTime: syncEngine.lastSyncTime,
      failedCount: failedOperations,
      syncProgress,
      currentEntityBeingSynced: syncEngine.currentEntityBeingSynced,
      processedItems: syncEngine.processedItems,
      totalItems: syncEngine.totalItems,
      failedItems: syncEngine.failedItems,
      successfulItems: syncEngine.successfulItems,

      totalSyncOperations,
      successfulOperations,
      failedOperations,
      conflictsDetected: conflictLog.length,
      averageSyncDuration,
      lastSyncDuration: syncEngine.lastSyncDuration,
    };
  }

  /** Manual Trigger: Trigger immediate sync */
  public syncNow(): void {
    syncEngine.processQueue();
  }

  /** Manual Control: Retry failed items */
  public retryFailed(): void {
    syncEngine.processQueue();
  }

  /** Manual Control: Clear completed (synced) items from the queue */
  public clearCompleted(): void {
    syncQueueManager.clearSynced();
    this.notify();
  }

  /** Get the last 50 recorded sync log events */
  public getHistory(): SyncLogEvent[] {
    return loadSyncHistory();
  }

  /** Get conflict log entries */
  public getConflictLog(): ConflictLogEntry[] {
    return loadConflictLog();
  }
}

/** Singleton instance of SyncCenterService */
export const syncCenter = new SyncCenterService();

/**
 * Reusable React Hook to consume Sync Center state & diagnostics.
 */
export function useSyncCenter(): SyncCenterSnapshot & {
  syncNow: () => void;
  retryFailed: () => void;
  clearCompleted: () => void;
  getHistory: () => SyncLogEvent[];
  getConflictLog: () => ConflictLogEntry[];
} {
  const [snapshot, setSnapshot] = useState<SyncCenterSnapshot>(() => syncCenter.getSnapshot());

  useEffect(() => {
    const update = () => setSnapshot(syncCenter.getSnapshot());
    update();
    const unsubscribe = syncCenter.subscribe(update);
    return unsubscribe;
  }, []);

  return {
    ...snapshot,
    syncNow: () => syncCenter.syncNow(),
    retryFailed: () => syncCenter.retryFailed(),
    clearCompleted: () => syncCenter.clearCompleted(),
    getHistory: () => syncCenter.getHistory(),
    getConflictLog: () => syncCenter.getConflictLog(),
  };
}
