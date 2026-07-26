/**
 * Notification Preferences Service.
 *
 * Manages user settings for notification categories and delivery channels.
 * Uses getStorageAdapter() for platform independence across Web & Native.
 */

import { getStorageAdapter } from "@/lib/offline/platform-storage.adapter";

const PREFS_STORAGE_KEY = "roost_notification_preferences";

export interface NotificationPreferences {
  // Category Toggles
  study: boolean;
  tasks: boolean;
  calendar: boolean;
  resources: boolean;
  team: boolean;
  announcements: boolean;
  reminders: boolean;

  // Delivery Channel Toggles
  sound: boolean;
  vibration: boolean;
  badge: boolean;
  androidEnabled: boolean;
  inAppEnabled: boolean;
}

const DEFAULT_PREFERENCES: NotificationPreferences = {
  study: true,
  tasks: true,
  calendar: true,
  resources: true,
  team: true,
  announcements: true,
  reminders: true,
  sound: true,
  vibration: true,
  badge: true,
  androidEnabled: true,
  inAppEnabled: true,
};

export class NotificationPreferencesService {
  private preferences: NotificationPreferences;
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.preferences = this.loadFromStorage();
  }

  private loadFromStorage(): NotificationPreferences {
    try {
      const raw = getStorageAdapter().getItem(PREFS_STORAGE_KEY);
      if (raw) {
        return { ...DEFAULT_PREFERENCES, ...JSON.parse(raw) };
      }
    } catch {
      // Fallback to default
    }
    return { ...DEFAULT_PREFERENCES };
  }

  private persist(): void {
    try {
      getStorageAdapter().setItem(PREFS_STORAGE_KEY, JSON.stringify(this.preferences));
      this.listeners.forEach((fn) => fn());
    } catch {
      // Storage error fallback
    }
  }

  public getPreferences(): NotificationPreferences {
    return { ...this.preferences };
  }

  public updatePreferences(patch: Partial<NotificationPreferences>): NotificationPreferences {
    this.preferences = { ...this.preferences, ...patch };
    this.persist();
    return { ...this.preferences };
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public isCategoryEnabled(type: string): boolean {
    if (type.startsWith("task")) return this.preferences.tasks;
    if (type.startsWith("study")) return this.preferences.study;
    if (type.startsWith("calendar")) return this.preferences.calendar;
    if (type.startsWith("resource")) return this.preferences.resources;
    if (type.startsWith("team")) return this.preferences.team;
    if (type === "workspace_announcement") return this.preferences.announcements;
    if (type.includes("reminder")) return this.preferences.reminders;
    return true;
  }
}

export const notificationPreferencesService = new NotificationPreferencesService();
