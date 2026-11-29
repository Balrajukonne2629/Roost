/**
 * Android Local Notifications Service.
 *
 * Native Capacitor bridge for @capacitor/local-notifications.
 * Configures Android Notification Channels, displays system tray alerts,
 * and handles deep-link routing when users tap notifications.
 */

import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import type { NotificationItem } from "@/lib/repositories/notification.repository";
import { notificationPreferencesService } from "./notification-preferences.service";

export const ANDROID_CHANNELS = {
  tasks: {
    id: "roost_tasks",
    name: "Task Notifications",
    description: "Alerts for assigned tasks, due dates, and task completion.",
    importance: 4, // High
  },
  study: {
    id: "roost_study",
    name: "Study & Goal Notifications",
    description: "Alerts for study sessions, streaks, and study goals.",
    importance: 4, // High
  },
  timer: {
    id: "roost_timer_v2",
    name: "Active Study Timer",
    description: "Silent status bar notification for ongoing study timer.",
    importance: 2, // Low - silent in-place updates, no heads-up popups or sounds
  },
  calendar: {
    id: "roost_calendar",
    name: "Calendar Notifications",
    description: "Reminders for upcoming calendar events and deadlines.",
    importance: 4, // High
  },
  checkpoints: {
    id: "study_checkpoints",
    name: "Study Checkpoints",
    description: "Custom sound & alert when a study checkpoint milestone is reached.",
    importance: 4, // High
    sound: "roost_checkpoint.wav",
  },
  system: {
    id: "roost_system",
    name: "System & Team Alerts",
    description: "Announcements, team updates, and system notifications.",
    importance: 3, // Default/Medium
  },
};

const ALLOWED_ROUTES = new Set([
  "/",
  "/work",
  "/tasks",
  "/calendar",
  "/timer",
  "/vault",
  "/announcements",
  "/team",
  "/analytics",
  "/notifications",
]);

/**
 * Validates and sanitizes a deep link path to prevent open redirect or script injection attacks.
 */
export function sanitizeAndValidateDeepLink(path?: string | null): string {
  if (!path || typeof path !== "string") return "/notifications";

  const trimmed = path.trim().toLowerCase();

  // Reject dangerous schemes
  if (
    trimmed.startsWith("javascript:") ||
    trimmed.startsWith("intent:") ||
    trimmed.startsWith("file:") ||
    trimmed.startsWith("content:") ||
    trimmed.startsWith("http:") ||
    trimmed.startsWith("https:") ||
    trimmed.startsWith("//")
  ) {
    return "/notifications";
  }

  // Ensure leading slash and check against route whitelist
  const normalized = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  const baseRoute = normalized.split("?")[0].split("#")[0];

  if (ALLOWED_ROUTES.has(baseRoute)) {
    return normalized;
  }

  return "/notifications";
}

export function getChannelIdForType(type: string): string {
  if (type === "study_checkpoint" || type === "checkpoint_reached") return ANDROID_CHANNELS.checkpoints.id;
  if (type.startsWith("task")) return ANDROID_CHANNELS.tasks.id;
  if (type.startsWith("study")) return ANDROID_CHANNELS.study.id;
  if (type.startsWith("calendar")) return ANDROID_CHANNELS.calendar.id;
  return ANDROID_CHANNELS.system.id;
}

export function getDeepLinkPathForType(entityType?: string | null, type?: string): string {
  let target = "/notifications";
  if (entityType === "task" || type?.startsWith("task")) target = "/work";
  else if (entityType === "calendar" || type?.startsWith("calendar")) target = "/calendar";
  else if (entityType === "study_goal" || type?.startsWith("study") || type === "study_checkpoint") target = "/timer";
  else if (entityType === "vault_item" || type?.startsWith("resource")) target = "/vault";
  else if (type === "workspace_announcement") target = "/announcements";
  else if (type?.startsWith("team") || type?.startsWith("activity")) target = "/team";
  else if (type?.startsWith("achievement")) target = "/analytics";

  return sanitizeAndValidateDeepLink(target);
}

class AndroidLocalNotificationsService {
  private isInitialized = false;

  constructor() {
    this.init();
  }

  public async init(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    if (this.isInitialized) return;

    try {
      // 1. Create Android Notification Channels per category
      await LocalNotifications.createChannel({
        id: ANDROID_CHANNELS.tasks.id,
        name: ANDROID_CHANNELS.tasks.name,
        description: ANDROID_CHANNELS.tasks.description,
        importance: ANDROID_CHANNELS.tasks.importance as any,
        vibration: true,
      });

      await LocalNotifications.createChannel({
        id: ANDROID_CHANNELS.study.id,
        name: ANDROID_CHANNELS.study.name,
        description: ANDROID_CHANNELS.study.description,
        importance: ANDROID_CHANNELS.study.importance as any,
        vibration: true,
      });

      await LocalNotifications.createChannel({
        id: ANDROID_CHANNELS.checkpoints.id,
        name: ANDROID_CHANNELS.checkpoints.name,
        description: ANDROID_CHANNELS.checkpoints.description,
        importance: ANDROID_CHANNELS.checkpoints.importance as any,
        sound: ANDROID_CHANNELS.checkpoints.sound,
        vibration: true,
      });

      // Delete legacy timer channel so old devices clear old sound/importance configuration
      try {
        await LocalNotifications.deleteChannel({ id: "roost_timer" });
      } catch {
        // Ignored
      }

      await LocalNotifications.createChannel({
        id: ANDROID_CHANNELS.timer.id,
        name: ANDROID_CHANNELS.timer.name,
        description: ANDROID_CHANNELS.timer.description,
        importance: ANDROID_CHANNELS.timer.importance as any,
        vibration: false,
      });

      await LocalNotifications.createChannel({
        id: ANDROID_CHANNELS.calendar.id,
        name: ANDROID_CHANNELS.calendar.name,
        description: ANDROID_CHANNELS.calendar.description,
        importance: ANDROID_CHANNELS.calendar.importance as any,
        vibration: true,
      });

      await LocalNotifications.createChannel({
        id: ANDROID_CHANNELS.system.id,
        name: ANDROID_CHANNELS.system.name,
        description: ANDROID_CHANNELS.system.description,
        importance: ANDROID_CHANNELS.system.importance as any,
        vibration: false,
      });

      // 2. Request Notification permissions on Android 13+ (API 33+)
      const status = await LocalNotifications.checkPermissions();
      if (status.display !== "granted") {
        await LocalNotifications.requestPermissions();
      }

      // 3. Register Deep Link and Notification Received action listeners
      LocalNotifications.addListener("localNotificationReceived", (notification) => {
        console.log("[CHECKPOINT] Native notification received", notification);
        console.log("[CHECKPOINT] Android notification posted", notification.id);
        if (notification.id && typeof window !== "undefined") {
          try {
            localStorage.setItem(`roost_checkpoint_delivered_${notification.id}`, String(Date.now()));
          } catch {}
        }
      });

      LocalNotifications.addListener("localNotificationActionPerformed", (action) => {
        const extra = action.notification.extra;
        if (extra && extra.deepLink && typeof window !== "undefined") {
          const validated = sanitizeAndValidateDeepLink(extra.deepLink);
          if (window.location.pathname !== validated) {
            window.location.href = validated;
          }
        }
      });

      this.isInitialized = true;
    } catch {
      // Graceful fallback for non-native / test environments
    }
  }

  /**
   * Check whether exact alarm capabilities and notification permissions are active.
   */
  public async checkExactAlarmCapability(): Promise<{
    exactAlarmAvailable: boolean;
    notificationsGranted: boolean;
  }> {
    if (!Capacitor.isNativePlatform()) {
      return { exactAlarmAvailable: true, notificationsGranted: true };
    }
    try {
      const status = await LocalNotifications.checkPermissions();
      const notificationsGranted = status.display === "granted";
      // Exact alarm is supported natively on Android with USE_EXACT_ALARM in manifest
      return { exactAlarmAvailable: true, notificationsGranted };
    } catch {
      return { exactAlarmAvailable: false, notificationsGranted: false };
    }
  }

  /**
   * Check whether a specific checkpoint notification ID has been marked as delivered.
   */
  public isCheckpointDelivered(notifId: number): boolean {
    if (typeof window === "undefined") return false;
    try {
      return !!localStorage.getItem(`roost_checkpoint_delivered_${notifId}`);
    } catch {
      return false;
    }
  }

  /**
   * Mark a specific checkpoint notification ID as delivered.
   */
  public markCheckpointDelivered(notifId: number): void {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(`roost_checkpoint_delivered_${notifId}`, String(Date.now()));
    } catch {}
  }

  public async scheduleLocalNotification(item: NotificationItem): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;

    const prefs = notificationPreferencesService.getPreferences();
    if (!prefs.androidEnabled) return;

    try {
      const channelId = getChannelIdForType(item.type);
      const deepLink = getDeepLinkPathForType(item.entity_type, item.type);

      // Generate a numeric 32-bit ID from string notification ID
      const notifId = Math.abs(
        item.id.split("").reduce((acc, char) => (acc << 5) - acc + char.charCodeAt(0), 0)
      ) % 2147483647;

      // Sanitize payload content
      const safeTitle = (item.title || "Notification").slice(0, 100);
      const safeBody = (item.description || "").slice(0, 250);

      await LocalNotifications.schedule({
        notifications: [
          {
            id: notifId,
            title: safeTitle,
            body: safeBody,
            channelId,
            silent: !prefs.sound,
            extra: {
              id: item.id,
              entity_type: item.entity_type,
              entity_id: item.entity_id,
              deepLink,
            },
            actionTypeId: "OPEN_TARGET",
          },
        ],
      });
    } catch {
      // Fallback
    }
  }

  /**
   * Schedule a native Android checkpoint notification at a specific future Date.
   * Android OS AlarmManager handles delivering this with custom sound even when Roost
   * is backgrounded, suspended, or screen is locked.
   */
  public async scheduleScheduledCheckpoint(
    notifId: number,
    subject: string,
    checkpointLabel: string,
    triggerDate: Date
  ): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;

    try {
      const prefs = notificationPreferencesService.getPreferences();
      if (!prefs.androidEnabled) return;

      // Cancel any existing notification with this ID first
      await this.cancelScheduledNotification(notifId);

      const safeSubject = (subject || "Study Session").slice(0, 80);

      console.log("[CHECKPOINT] Scheduling checkpoint", {
        notificationId: notifId,
        subject: safeSubject,
        checkpointLabel,
        targetTimestamp: triggerDate.getTime(),
        targetDate: triggerDate.toISOString(),
      });

      await LocalNotifications.schedule({
        notifications: [
          {
            id: notifId,
            title: "🎯 Study checkpoint reached",
            body: `${safeSubject} · ${checkpointLabel} completed`,
            channelId: ANDROID_CHANNELS.checkpoints.id,
            schedule: {
              at: triggerDate,
              allowWhileIdle: true,
            },
            sound: ANDROID_CHANNELS.checkpoints.sound,
            silent: !prefs.sound,
            extra: {
              deepLink: "/timer",
              entity_type: "study_goal",
              type: "study_checkpoint",
            },
            actionTypeId: "OPEN_TARGET",
          },
        ],
      });

      console.log("[CHECKPOINT] Native schedule request completed", { notificationId: notifId });
    } catch (e) {
      console.error("[CHECKPOINT_NATIVE] Error scheduling native local checkpoint notification", e);
    }
  }

  /**
   * Cancel a scheduled native checkpoint notification (used on Pause, Break, or Stop).
   */
  public async cancelScheduledNotification(notifId: number): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;

    try {
      console.log("[CHECKPOINT] Cancelling native scheduled notification", { notificationId: notifId });
      await LocalNotifications.cancel({
        notifications: [{ id: notifId }],
      });
    } catch {
      // Ignored
    }
  }
}

export const androidLocalNotificationsService = new AndroidLocalNotificationsService();
