/**
 * Sync Queue Model and Service.
 *
 * Captures create, update, and delete operations performed while offline or pending synchronization.
 */

import { getStorageAdapter } from "./platform-storage.adapter";
import { getDeviceId } from "./device-identity";

export type SyncOperation = "create" | "update" | "delete";

export type EntityType =
  | "study_session"
  | "study_activity"
  | "task"
  | "calendar_event"
  | "vault_resource"
  | (string & {});

export type QueueItemStatus = "pending" | "synced" | "dead_letter";

export interface SyncQueueItem {
  id: string;
  entityType: EntityType;
  operation: SyncOperation;
  payload: Record<string, unknown>;
  createdAt: string;
  synced: boolean;
  deviceId?: string;
  userId?: string;
  retryCount?: number;
  lastError?: string;
  status?: QueueItemStatus;
}

export interface ISyncQueue {
  enqueue(
    entityType: EntityType,
    operation: SyncOperation,
    payload: Record<string, unknown>
  ): SyncQueueItem;
  getPendingItems(): SyncQueueItem[];
  getAllItems(): SyncQueueItem[];
  markSynced(id: string): void;
  markDeadLetter(id: string, errorMsg: string): void;
  incrementRetry(id: string, errorMsg: string, maxRetries?: number): void;
  clearSynced(): void;
  removeItem(id: string): void;
}

const QUEUE_KEY = "roost_sync_queue";

/**
 * Reusable local-storage backed Sync Queue implementation.
 */
export class SyncQueueManager implements ISyncQueue {
  private items: SyncQueueItem[] = [];

  constructor() {
    this.loadFromStorage();
  }

  private loadFromStorage(): void {
    try {
      const raw = getStorageAdapter().getItem(QUEUE_KEY);
      if (raw) {
        this.items = JSON.parse(raw);
      }
    } catch {
      this.items = [];
    }
  }

  private saveToStorage(): void {
    try {
      getStorageAdapter().setItem(QUEUE_KEY, JSON.stringify(this.items));
    } catch {
      // Ignore storage quota errors
    }
  }

  enqueue(
    entityType: EntityType,
    operation: SyncOperation,
    payload: Record<string, unknown>
  ): SyncQueueItem {
    const item: SyncQueueItem = {
      id: `sync-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      entityType,
      operation,
      payload,
      createdAt: new Date().toISOString(),
      synced: false,
      deviceId: getDeviceId(),
      retryCount: 0,
      status: "pending",
    };

    this.items.push(item);
    this.saveToStorage();
    return item;
  }

  getPendingItems(): SyncQueueItem[] {
    return this.items.filter((item) => !item.synced && item.status !== "dead_letter");
  }

  getAllItems(): SyncQueueItem[] {
    return [...this.items];
  }

  markSynced(id: string): void {
    const target = this.items.find((item) => item.id === id);
    if (target) {
      target.synced = true;
      target.status = "synced";
      this.saveToStorage();
    }
  }

  markDeadLetter(id: string, errorMsg: string): void {
    const target = this.items.find((item) => item.id === id);
    if (target) {
      target.status = "dead_letter";
      target.lastError = errorMsg;
      this.saveToStorage();
    }
  }

  incrementRetry(id: string, errorMsg: string, maxRetries = 3): void {
    const target = this.items.find((item) => item.id === id);
    if (target) {
      target.retryCount = (target.retryCount || 0) + 1;
      target.lastError = errorMsg;
      if (target.retryCount >= maxRetries) {
        target.status = "dead_letter";
      }
      this.saveToStorage();
    }
  }

  clearSynced(): void {
    this.items = this.items.filter((item) => !item.synced && item.status !== "dead_letter");
    this.saveToStorage();
  }

  removeItem(id: string): void {
    this.items = this.items.filter((item) => item.id !== id);
    this.saveToStorage();
  }
}

/** Singleton Sync Queue instance for application-wide enqueueing */
export const syncQueueManager = new SyncQueueManager();
