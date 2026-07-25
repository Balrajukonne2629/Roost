/**
 * Offline Team Presence Cache.
 *
 * Persists the latest member presence snapshot in key-value storage.
 * Uses getStorageAdapter() for platform independence across Web, iOS, and Android.
 */

import type { MemberPresence } from "@/lib/repositories/presence.repository";
import { getStorageAdapter } from "./platform-storage.adapter";

const SNAPSHOT_KEY = "roost_team_presence_snapshot";

class OfflinePresenceCache {
  private cache: Map<string, MemberPresence> = new Map();

  constructor() {
    this.loadFromStorage();
  }

  private loadFromStorage() {
    try {
      const raw = getStorageAdapter().getItem(SNAPSHOT_KEY);
      if (raw) {
        const items = JSON.parse(raw) as MemberPresence[];
        items.forEach((item) => this.cache.set(item.user_id, item));
      }
    } catch {
      // Ignore parse errors
    }
  }

  private persist() {
    try {
      const items = Array.from(this.cache.values());
      getStorageAdapter().setItem(SNAPSHOT_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage errors
    }
  }

  public saveSnapshot(members: MemberPresence[]): void {
    members.forEach((m) => this.cache.set(m.user_id, m));
    this.persist();
  }

  public getSnapshot(): MemberPresence[] {
    return Array.from(this.cache.values());
  }
}

export const offlinePresenceCache = new OfflinePresenceCache();
