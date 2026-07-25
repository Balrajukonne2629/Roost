/**
 * Offline Notification Cache Manager.
 *
 * Persists up to 300 notifications in key-value storage.
 * Uses getStorageAdapter() for platform independence across Web, iOS, and Android.
 */

import type { NotificationItem } from "@/lib/repositories/notification.repository";
import { getStorageAdapter } from "./platform-storage.adapter";

const CACHE_KEY = "roost_cached_notifications";
const MAX_CACHE_ITEMS = 300;

class OfflineNotificationCache {
  private cache: Map<string, NotificationItem> = new Map();

  constructor() {
    this.loadFromStorage();
  }

  private loadFromStorage() {
    try {
      const raw = getStorageAdapter().getItem(CACHE_KEY);
      if (raw) {
        const items = JSON.parse(raw) as NotificationItem[];
        items.forEach((item) => this.cache.set(item.id, item));
      }
    } catch {
      // Ignore parse errors
    }
  }

  private persist() {
    try {
      const sorted = Array.from(this.cache.values())
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .slice(0, MAX_CACHE_ITEMS);

      getStorageAdapter().setItem(CACHE_KEY, JSON.stringify(sorted));
    } catch {
      // Ignore storage errors
    }
  }

  public saveNotifications(newItems: NotificationItem[]): void {
    newItems.forEach((item) => this.cache.set(item.id, item));
    this.persist();
  }

  public getById(id: string): NotificationItem | null {
    return this.cache.get(id) ?? null;
  }

  public removeNotification(id: string): void {
    this.cache.delete(id);
    this.persist();
  }

  public markRead(id: string): void {
    const item = this.cache.get(id);
    if (item) {
      this.cache.set(id, { ...item, read: true });
      this.persist();
    }
  }

  public markAllRead(): void {
    this.cache.forEach((value, key) => {
      this.cache.set(key, { ...value, read: true });
    });
    this.persist();
  }

  public getNotifications(limit = 100, offset = 0): NotificationItem[] {
    const sorted = Array.from(this.cache.values())
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    return sorted.slice(offset, offset + limit);
  }
}

export const offlineNotificationCache = new OfflineNotificationCache();
