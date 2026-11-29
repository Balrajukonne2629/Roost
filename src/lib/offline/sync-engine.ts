/**
 * Sync Engine Service and Hook.
 *
 * Automatically processes pending offline SyncQueueItems when the application is online.
 * Uses repository layer for data access and never blocks the UI.
 */

import { useEffect, useState } from "react";
import { networkStatusService } from "./use-network-status";
import { syncQueueManager, type SyncQueueItem } from "./sync-queue.model";
import {
  studySessionsRepository,
  type StudySessionInsert,
  type StudySessionUpdate,
} from "@/lib/repositories/study-sessions.repository";
import {
  tasksRepository,
  type TaskInsert,
  type TaskUpdate,
} from "@/lib/repositories/tasks.repository";
import {
  calendarEventsRepository,
  type CalendarEventInsert,
  type CalendarEventUpdate,
} from "@/lib/repositories/calendar-events.repository";
import { recordSyncEvent } from "./sync-history";
import { resolveConflict } from "./conflict-resolver";

type SyncListener = () => void;

class SyncEngine {
  private syncing = false;
  private lastSync: string | null = null;
  private listeners: Set<SyncListener> = new Set();

  // Metrics tracking
  public currentEntityBeingSynced: string | null = null;
  public processedItems = 0;
  public totalItems = 0;
  public failedItems = 0;
  public successfulItems = 0;
  public lastSyncDuration = 0; // ms

  constructor() {
    if (typeof window !== "undefined") {
      networkStatusService.subscribe((isOnline) => {
        if (isOnline) {
          this.processQueue();
        }
      });

      if (networkStatusService.isOnline) {
        setTimeout(() => this.processQueue(), 1000);
      }
    }
  }

  public get isSyncing(): boolean {
    return this.syncing;
  }

  public get lastSyncTime(): string | null {
    return this.lastSync;
  }

  public getPendingCount(): number {
    return syncQueueManager.getPendingItems().length;
  }

  public subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    this.listeners.forEach((fn) => fn());
  }

  /**
   * Non-blocking queue processing.
   * Uploads pending Study Sessions, Tasks, and Calendar Events through their respective repositories in operation order.
   */
  public async processQueue(): Promise<void> {
    if (this.syncing || !networkStatusService.isOnline) return;

    const pending = syncQueueManager.getPendingItems();
    if (pending.length === 0) return;

    const queueStartTime = performance.now();
    this.syncing = true;
    this.totalItems = pending.length;
    this.processedItems = 0;
    this.failedItems = 0;
    this.successfulItems = 0;
    this.currentEntityBeingSynced = null;
    this.notify();

    try {
      for (const item of pending) {
        this.currentEntityBeingSynced = item.entityType;
        this.notify();

        const itemStartTime = performance.now();
        let success = false;
        let errMsg: string | undefined;

        try {
          if (item.entityType === "study_session") {
            success = await this.syncStudySession(item);
          } else if (item.entityType === "task") {
            success = await this.syncTask(item);
          } else if (item.entityType === "calendar_event") {
            success = await this.syncCalendarEvent(item);
          } else {
            success = false;
            errMsg = `Unsupported entity type: ${item.entityType}`;
          }
        } catch (e) {
          success = false;
          errMsg = e instanceof Error ? e.message : "Sync error";
        }

        const durationMs = Math.round(performance.now() - itemStartTime);
        this.processedItems++;

        if (success) {
          this.successfulItems++;
          syncQueueManager.markSynced(item.id);
          recordSyncEvent({
            timestamp: new Date().toISOString(),
            entity: item.entityType,
            operation: item.operation,
            result: "success",
            durationMs,
          });
        } else {
          this.failedItems++;
          // Fatal ConflictError: permanently dead-letter immediately to preserve payload without wasteful retry
          if (errMsg?.includes("CONFLICT_PAYLOAD_MISMATCH") || errMsg?.includes("ConflictError")) {
            syncQueueManager.markDeadLetter(item.id, errMsg);
          } else {
            syncQueueManager.incrementRetry(item.id, errMsg || "Failed to process sync operation");
          }
          recordSyncEvent({
            timestamp: new Date().toISOString(),
            entity: item.entityType,
            operation: item.operation,
            result: "failed",
            errorMessage: errMsg || "Failed to process sync operation",
            durationMs,
          });
        }

        this.notify();
      }

      this.lastSyncDuration = Math.round(performance.now() - queueStartTime);
      this.lastSync = new Date().toISOString();
    } catch {
      // Retried automatically
    } finally {
      this.syncing = false;
      this.currentEntityBeingSynced = null;
      this.notify();
    }
  }

  private async syncStudySession(item: SyncQueueItem): Promise<boolean> {
    if (item.operation === "create") {
      await studySessionsRepository.create(item.payload as unknown as StudySessionInsert);
      return true;
    } else if (item.operation === "update") {
      const { id, ...patch } = item.payload;
      if (id && typeof id === "string") {
        await studySessionsRepository.update(id, patch as StudySessionUpdate);
        return true;
      }
    } else if (item.operation === "delete") {
      const { id } = item.payload;
      if (id && typeof id === "string") {
        await studySessionsRepository.delete(id);
        return true;
      }
    }
    return false;
  }

  private async syncTask(item: SyncQueueItem): Promise<boolean> {
    if (item.operation === "create") {
      await tasksRepository.create(item.payload as unknown as TaskInsert);
      return true;
    } else if (item.operation === "update") {
      const { id, ...patch } = item.payload;
      if (id && typeof id === "string") {
        // Conflict check against remote version
        const remote = await tasksRepository.getById(id);
        if (remote) {
          resolveConflict("task", { id, ...patch } as { id: string; updated_at?: string }, remote);
        }
        await tasksRepository.update(id, patch as TaskUpdate);
        return true;
      }
    } else if (item.operation === "delete") {
      const { id } = item.payload;
      if (id && typeof id === "string") {
        await tasksRepository.delete(id);
        return true;
      }
    }
    return false;
  }

  private async syncCalendarEvent(item: SyncQueueItem): Promise<boolean> {
    if (item.operation === "create") {
      await calendarEventsRepository.create(item.payload as unknown as CalendarEventInsert);
      return true;
    } else if (item.operation === "update") {
      const { id, ...patch } = item.payload;
      if (id && typeof id === "string") {
        // Conflict check against remote version
        const remote = await calendarEventsRepository.getById(id);
        if (remote) {
          resolveConflict(
            "calendar_event",
            { id, ...patch } as { id: string; updated_at?: string },
            remote,
          );
        }
        await calendarEventsRepository.update(id, patch as CalendarEventUpdate);
        return true;
      }
    } else if (item.operation === "delete") {
      const { id } = item.payload;
      if (id && typeof id === "string") {
        await calendarEventsRepository.delete(id);
        return true;
      }
    }
    return false;
  }
}

/** Singleton Sync Engine instance */
export const syncEngine = new SyncEngine();

export interface SyncStatus {
  pendingCount: number;
  lastSyncTime: string | null;
  isSyncing: boolean;
  triggerSync: () => void;
}

/**
 * Reusable React hook for monitoring offline sync status.
 */
export function useSyncStatus(): SyncStatus {
  const [pendingCount, setPendingCount] = useState(() => syncEngine.getPendingCount());
  const [lastSyncTime, setLastSyncTime] = useState(() => syncEngine.lastSyncTime);
  const [isSyncing, setIsSyncing] = useState(() => syncEngine.isSyncing);

  useEffect(() => {
    const update = () => {
      setPendingCount(syncEngine.getPendingCount());
      setLastSyncTime(syncEngine.lastSyncTime);
      setIsSyncing(syncEngine.isSyncing);
    };

    update();
    const unsubscribe = syncEngine.subscribe(update);
    return unsubscribe;
  }, []);

  return {
    pendingCount,
    lastSyncTime,
    isSyncing,
    triggerSync: () => syncEngine.processQueue(),
  };
}
