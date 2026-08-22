/**
 * Desktop Notifications Service.
 *
 * Dedicated native notification bridge for Windows/macOS/Linux via Tauri v2.
 * Connects to the native Rust CheckpointScheduler in src-tauri/src/main.rs,
 * providing 100% reliable background execution even when WebView2 is minimized.
 */

export class DesktopNotificationsService {
  /**
   * Detects if the current runtime environment is Tauri Desktop.
   */
  public isDesktop(): boolean {
    if (typeof window === "undefined") return false;
    return !!(
      (window as any).__TAURI__ ||
      (window as any).__TAURI_INTERNALS__ ||
      navigator.userAgent.includes("Tauri")
    );
  }

  /**
   * Invokes a Tauri IPC command safely without throwing runtime crashes.
   */
  private async invokeTauri<T = any>(cmd: string, args: Record<string, any> = {}): Promise<T | null> {
    if (!this.isDesktop()) return null;
    try {
      if ((window as any).__TAURI_INTERNALS__?.invoke) {
        return await (window as any).__TAURI_INTERNALS__.invoke(cmd, args);
      }
      if ((window as any).__TAURI__?.core?.invoke) {
        return await (window as any).__TAURI__.core.invoke(cmd, args);
      }
    } catch (e) {
      console.warn(`[DESKTOP_NOTIF] IPC command '${cmd}' error:`, e);
    }
    return null;
  }

  /**
   * Checks whether desktop notification permissions are active.
   */
  public async checkPermission(): Promise<boolean> {
    if (!this.isDesktop()) {
      if (typeof window !== "undefined" && "Notification" in window) {
        return Notification.permission === "granted";
      }
      return false;
    }
    const res = await this.invokeTauri<string>("check_desktop_notification_permission");
    return res === "granted";
  }

  /**
   * Requests desktop notification permissions if needed.
   */
  public async requestPermission(): Promise<boolean> {
    if (!this.isDesktop()) {
      if (typeof window !== "undefined" && "Notification" in window) {
        if (Notification.permission === "granted") return true;
        const res = await Notification.requestPermission();
        return res === "granted";
      }
      return false;
    }
    const res = await this.invokeTauri<string>("request_desktop_notification_permission");
    return res === "granted";
  }

  /**
   * Dispatches an immediate native Windows/macOS/Linux toast notification via Tauri.
   */
  public async showNotification(title: string, body: string): Promise<boolean> {
    if (!this.isDesktop()) {
      if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
        try {
          new Notification(title, { body });
          return true;
        } catch {
          return false;
        }
      }
      return false;
    }
    const res = await this.invokeTauri<boolean>("show_desktop_notification", { title, body });
    return res ?? true;
  }

  /**
   * Schedules a native background desktop checkpoint notification at a target Date.
   * Runs inside the Rust OS process so it executes reliably when minimized.
   */
  public async scheduleCheckpoint(
    notifId: number,
    subject: string,
    checkpointLabel: string,
    targetDate: Date
  ): Promise<boolean> {
    if (!this.isDesktop()) return false;

    const delaySeconds = Math.max(1, Math.floor((targetDate.getTime() - Date.now()) / 1000));
    const safeSubject = (subject || "Study Session").slice(0, 80);
    const title = "🎯 Study checkpoint reached";
    const body = `${safeSubject} · ${checkpointLabel} completed`;

    try {
      // Store local scheduling metadata
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem(
            `roost_desktop_scheduled_${notifId}`,
            JSON.stringify({
              id: notifId,
              subject: safeSubject,
              checkpointLabel,
              targetTimestamp: targetDate.getTime(),
              scheduledAt: Date.now(),
            })
          );
        } catch {}
      }

      console.log("[DESKTOP_NOTIF] Scheduling native desktop checkpoint", {
        notificationId: notifId,
        subject: safeSubject,
        delaySeconds,
        targetTimestamp: targetDate.getTime(),
      });

      const res = await this.invokeTauri<boolean>("schedule_desktop_checkpoint", {
        id: notifId,
        title,
        body,
        delaySeconds,
      });

      return res ?? true;
    } catch (e) {
      console.error("[DESKTOP_NOTIF] Error scheduling native desktop notification:", e);
      return false;
    }
  }

  /**
   * Cancels a pending native background desktop checkpoint notification.
   */
  public async cancelCheckpoint(notifId: number): Promise<boolean> {
    if (!this.isDesktop()) return false;

    try {
      if (typeof window !== "undefined") {
        try {
          localStorage.removeItem(`roost_desktop_scheduled_${notifId}`);
        } catch {}
      }

      console.log("[DESKTOP_NOTIF] Cancelling native desktop checkpoint", { notificationId: notifId });
      const res = await this.invokeTauri<boolean>("cancel_desktop_checkpoint", { id: notifId });
      return res ?? true;
    } catch (e) {
      console.warn("[DESKTOP_NOTIF] Error cancelling native desktop notification:", e);
      return false;
    }
  }

  /**
   * Checks whether a specific checkpoint notification has already been recorded as delivered.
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
   * Marks a specific checkpoint notification as delivered.
   */
  public markCheckpointDelivered(notifId: number): void {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(`roost_checkpoint_delivered_${notifId}`, String(Date.now()));
    } catch {}
  }
}

export const desktopNotificationsService = new DesktopNotificationsService();
