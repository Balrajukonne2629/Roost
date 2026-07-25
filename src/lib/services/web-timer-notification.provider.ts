/**
 * Web Notification Provider Implementation.
 *
 * Uses the Web Notifications API and Service Worker tag management
 * to display persistent, updateable study timer notifications.
 */

import type { ITimerNotificationProvider, TimerStatus } from "./timer-notification-provider.interface";

function formatDuration(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  const h = Math.floor(m / 60);
  const remM = m % 60;

  if (h > 0) {
    return `${h}h ${remM}m ${s}s`;
  }
  return `${remM}m ${s}s`;
}

export class WebTimerNotificationProvider implements ITimerNotificationProvider {
  private activeNotification: Notification | null = null;
  private readonly notificationTag = "roost-study-timer";

  public async requestPermission(): Promise<boolean> {
    if (typeof window === "undefined" || !("Notification" in window)) {
      return false;
    }

    if (Notification.permission === "granted") {
      return true;
    }

    if (Notification.permission !== "denied") {
      const result = await Notification.requestPermission();
      return result === "granted";
    }

    return false;
  }

  public async showOrUpdate(
    status: TimerStatus,
    sessionName: string,
    elapsedSeconds: number
  ): Promise<void> {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "granted") return;

    const statusLabel =
      status === "running"
        ? "Running"
        : status === "paused"
        ? "Paused"
        : status === "break"
        ? "On Break"
        : "Completed";

    const title = `Roost · ${sessionName || "Study Session"}`;
    const body = `Status: ${statusLabel} | Elapsed: ${formatDuration(elapsedSeconds)}`;

    try {
      // Use ServiceWorker if available, else fall back to Notification constructor
      if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
        const registration = await navigator.serviceWorker.ready;
        await registration.showNotification(title, {
          body,
          tag: this.notificationTag,
          renotify: false,
          data: { url: "/timer" },
        } as NotificationOptions);
      } else {
        // Direct Web Notification fallback
        const notif = new Notification(title, {
          body,
          tag: this.notificationTag,
          renotify: false,
        } as NotificationOptions);

        notif.onclick = () => {
          window.focus();
          if (window.location.pathname !== "/timer") {
            window.location.href = "/timer";
          }
        };

        this.activeNotification = notif;
      }
    } catch {
      // Graceful error swallowing for restricted browser environments
    }
  }

  public async dismiss(): Promise<void> {
    if (this.activeNotification) {
      this.activeNotification.close();
      this.activeNotification = null;
    }

    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      try {
        const registration = await navigator.serviceWorker.ready;
        const notifs = await registration.getNotifications({ tag: this.notificationTag });
        notifs.forEach((n) => n.close());
      } catch {
        // Ignore errors
      }
    }
  }

  public async notifyCompleted(sessionName: string, focusSeconds: number): Promise<void> {
    await this.dismiss();

    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "granted") return;

    const title = `Roost · Session Completed 🎉`;
    const body = `Great job! You logged ${formatDuration(focusSeconds)} of focus in ${sessionName || "Study Session"}.`;

    try {
      const notif = new Notification(title, {
        body,
        tag: "roost-timer-completed",
      });

      notif.onclick = () => {
        window.focus();
        if (window.location.pathname !== "/timer") {
          window.location.href = "/timer";
        }
      };
    } catch {
      // Ignore
    }
  }
}
