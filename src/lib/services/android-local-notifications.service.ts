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
    id: "roost_timer",
    name: "Active Study Timer",
    description: "Silent status bar notification for ongoing study timer.",
    importance: 2, // Low - silent in-place updates, no heads-up popups
  },
  calendar: {
    id: "roost_calendar",
    name: "Calendar Notifications",
    description: "Reminders for upcoming calendar events and deadlines.",
    importance: 4, // High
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
  if (type.startsWith("task")) return ANDROID_CHANNELS.tasks.id;
  if (type.startsWith("study")) return ANDROID_CHANNELS.study.id;
  if (type.startsWith("calendar")) return ANDROID_CHANNELS.calendar.id;
  return ANDROID_CHANNELS.system.id;
}

export function getDeepLinkPathForType(entityType?: string | null, type?: string): string {
  let target = "/notifications";
  if (entityType === "task" || type?.startsWith("task")) target = "/tasks";
  else if (entityType === "calendar" || type?.startsWith("calendar")) target = "/calendar";
  else if (entityType === "study_goal" || type?.startsWith("study")) target = "/timer";
  else if (entityType === "vault_item" || type?.startsWith("resource")) target = "/vault";
  else if (type === "workspace_announcement") target = "/announcements";
  else if (type?.startsWith("team")) target = "/team";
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
        importance: ANDROID_CHANNELS.tasks.importance,
        vibration: true,
      });

      await LocalNotifications.createChannel({
        id: ANDROID_CHANNELS.study.id,
        name: ANDROID_CHANNELS.study.name,
        description: ANDROID_CHANNELS.study.description,
        importance: ANDROID_CHANNELS.study.importance,
        vibration: true,
      });

      await LocalNotifications.createChannel({
        id: ANDROID_CHANNELS.timer.id,
        name: ANDROID_CHANNELS.timer.name,
        description: ANDROID_CHANNELS.timer.description,
        importance: ANDROID_CHANNELS.timer.importance,
        vibration: false,
      });

      await LocalNotifications.createChannel({
        id: ANDROID_CHANNELS.calendar.id,
        name: ANDROID_CHANNELS.calendar.name,
        description: ANDROID_CHANNELS.calendar.description,
        importance: ANDROID_CHANNELS.calendar.importance,
        vibration: true,
      });

      await LocalNotifications.createChannel({
        id: ANDROID_CHANNELS.system.id,
        name: ANDROID_CHANNELS.system.name,
        description: ANDROID_CHANNELS.system.description,
        importance: ANDROID_CHANNELS.system.importance,
        vibration: false,
      });

      // 2. Request Notification permissions on Android 13+ (API 33+)
      const status = await LocalNotifications.checkPermissions();
      if (status.display !== "granted") {
        await LocalNotifications.requestPermissions();
      }

      // 3. Register Deep Link action listener with strict URL validation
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
}

export const androidLocalNotificationsService = new AndroidLocalNotificationsService();
