/**
 * Notification Delivery Service.
 *
 * Dedicated delivery subsystem. Decoupled from NotificationService creation/persistence.
 * Handles:
 * 1. Notification deduplication & DoS rate-limiting
 * 2. Category & channel user preference evaluation
 * 3. Platform delivery routing (Capacitor Android native, Web Browser API, In-App Reactive UI)
 */

import { Capacitor } from "@capacitor/core";
import type { NotificationItem } from "@/lib/repositories/notification.repository";
import { notificationPreferencesService } from "./notification-preferences.service";
import { androidLocalNotificationsService } from "./android-local-notifications.service";

import { playNotificationChime } from "./notification-sound.service";

class NotificationDeliveryService {
  private deliveredSet: Set<string> = new Set();
  private recentTimestamps: Map<string, number> = new Map();
  private deliveryHistoryWindow: number[] = [];

  /**
   * Delivers a created notification item across enabled channels.
   * Performs strict deduplication and rate-limiting (max 5 per 5s window).
   */
  public async deliver(item: NotificationItem): Promise<void> {
    if (!item || !item.id) return;

    const now = Date.now();

    // 1. Rate Limiting Check (max 5 notifications per 5 seconds)
    this.deliveryHistoryWindow = this.deliveryHistoryWindow.filter((t) => now - t < 5000);
    if (this.deliveryHistoryWindow.length >= 5) {
      // Exceeded delivery rate limit — drop extra notification delivery
      return;
    }
    this.deliveryHistoryWindow.push(now);

    // 2. Deduplication check (60-second window per item.id)
    const lastDelivered = this.recentTimestamps.get(item.id);
    if (lastDelivered && now - lastDelivered < 60000) {
      return;
    }

    this.deliveredSet.add(item.id);
    this.recentTimestamps.set(item.id, now);

    // Clean up old deduplication entries
    if (this.recentTimestamps.size > 500) {
      const cutoff = now - 60000;
      for (const [id, ts] of this.recentTimestamps.entries()) {
        if (ts < cutoff) {
          this.recentTimestamps.delete(id);
          this.deliveredSet.delete(id);
        }
      }
    }

    // 3. Evaluate User Category Preference
    if (!notificationPreferencesService.isCategoryEnabled(item.type)) {
      return;
    }

    const prefs = notificationPreferencesService.getPreferences();

    // 4. Play Web / In-App Notification Sound if sound preference is enabled
    if (prefs.sound && prefs.inAppEnabled) {
      playNotificationChime();
    }

    // 5. Channel Delivery Router
    if (Capacitor.isNativePlatform() && prefs.androidEnabled) {
      // Native Android Local Notification
      await androidLocalNotificationsService.scheduleLocalNotification(item);
    } else if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
      // Browser Notification Fallback (if window is not active)
      try {
        if (document.hidden) {
          const safeTitle = (item.title || "Notification").slice(0, 100);
          const safeBody = (item.description || "").slice(0, 250);
          new Notification(safeTitle, {
            body: safeBody,
            tag: item.id,
          });
        }
      } catch {
        // Fallback for restricted browser contexts
      }
    }
  }
}

export const notificationDeliveryService = new NotificationDeliveryService();
