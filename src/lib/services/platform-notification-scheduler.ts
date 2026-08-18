/**
 * Platform Notification Scheduler Abstraction.
 *
 * Provides a unified, platform-aware scheduler interface for:
 * - Android (Capacitor AlarmManager + TimedNotificationPublisher)
 * - Desktop (Tauri Rust Native CheckpointScheduler + Windows Toast)
 * - Web Browser (HTML5 Web Notifications API + ServiceWorker)
 */

import { Capacitor } from "@capacitor/core";
import { androidLocalNotificationsService } from "./android-local-notifications.service";
import { desktopNotificationsService } from "./desktop-notifications.service";

export type PlatformType = "android" | "desktop" | "web";

export class PlatformNotificationScheduler {
  /**
   * Detects current runtime platform.
   */
  public getPlatform(): PlatformType {
    if (Capacitor.isNativePlatform()) return "android";
    if (desktopNotificationsService.isDesktop()) return "desktop";
    return "web";
  }

  /**
   * Schedules a background checkpoint notification on the appropriate native platform.
   */
  public async scheduleCheckpoint(
    notifId: number,
    subject: string,
    checkpointLabel: string,
    targetDate: Date
  ): Promise<void> {
    const platform = this.getPlatform();

    if (platform === "android") {
      await androidLocalNotificationsService.scheduleScheduledCheckpoint(
        notifId,
        subject,
        checkpointLabel,
        targetDate
      );
    } else if (platform === "desktop") {
      await desktopNotificationsService.scheduleCheckpoint(
        notifId,
        subject,
        checkpointLabel,
        targetDate
      );
    }
  }

  /**
   * Cancels a pending background checkpoint notification on the appropriate native platform.
   */
  public async cancelCheckpoint(notifId: number): Promise<void> {
    const platform = this.getPlatform();

    if (platform === "android") {
      await androidLocalNotificationsService.cancelScheduledNotification(notifId);
    } else if (platform === "desktop") {
      await desktopNotificationsService.cancelCheckpoint(notifId);
    }
  }

  /**
   * Checks whether a checkpoint notification has already been delivered.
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
   * Marks a checkpoint notification as delivered.
   */
  public markCheckpointDelivered(notifId: number): void {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(`roost_checkpoint_delivered_${notifId}`, String(Date.now()));
    } catch {}
  }
}

export const platformNotificationScheduler = new PlatformNotificationScheduler();
