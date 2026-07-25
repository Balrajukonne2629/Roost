/**
 * Offline Team Activity Feed Cache.
 *
 * Persists up to 200 activity records in key-value storage.
 * Uses getStorageAdapter() for platform independence across Web, iOS, and Android.
 */

import type { ActivityItem } from "@/lib/repositories/activity.repository";
import { getStorageAdapter } from "./platform-storage.adapter";

const CACHE_KEY = "roost_cached_activities";
const MAX_CACHE_ITEMS = 200;

class OfflineActivityCache {
  private cache: Map<string, ActivityItem> = new Map();

  constructor() {
    this.loadFromStorage();
  }

  private loadFromStorage() {
    try {
      const raw = getStorageAdapter().getItem(CACHE_KEY);
      if (raw) {
        const items = JSON.parse(raw) as ActivityItem[];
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

  public saveActivities(newItems: ActivityItem[]): void {
    newItems.forEach((item) => this.cache.set(item.id, item));
    this.persist();
  }

  public getById(id: string): ActivityItem | null {
    return this.cache.get(id) ?? null;
  }

  public removeActivity(id: string): void {
    this.cache.delete(id);
    this.persist();
  }

  public getActivities(limit = 50, offset = 0): ActivityItem[] {
    const sorted = Array.from(this.cache.values())
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    return sorted.slice(offset, offset + limit);
  }
}

export const offlineActivityCache = new OfflineActivityCache();
