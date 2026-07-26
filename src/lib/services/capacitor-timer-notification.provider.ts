/**
 * Native Capacitor Android Foreground Study Timer Provider.
 *
 * Implements ITimerNotificationProvider for native Android status bar timer.
 * Displays a live, persistent, non-swipeable notification (ID: 888801) with
 * Google Maps / Samsung Clock style action buttons (Pause / Resume / Stop).
 */

import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import type { ITimerNotificationProvider, TimerStatus } from "./timer-notification-provider.interface";
import { ANDROID_CHANNELS } from "./android-local-notifications.service";

const FOREGROUND_TIMER_NOTIF_ID = 888801;
const VALID_ACTIONS = new Set(["PAUSE_SESSION", "RESUME_SESSION", "STOP_SESSION"]);

function formatDuration(totalSec: number): string {
  const m = Math.floor(Math.max(0, totalSec) / 60);
  const s = Math.floor(Math.max(0, totalSec)) % 60;
  const h = Math.floor(m / 60);
  const remM = m % 60;

  if (h > 0) {
    return `${h}h ${remM}m ${s}s`;
  }
  return `${remM}m ${s}s`;
}

export class CapacitorTimerNotificationProvider implements ITimerNotificationProvider {
  private isActionRegistered = false;
  private actionHandler?: (action: "pause" | "resume" | "stop") => void;
  private lastActionTimestamp = 0;

  constructor(actionHandler?: (action: "pause" | "resume" | "stop") => void) {
    this.actionHandler = actionHandler;
    this.initActionTypes();
  }

  public setActionHandler(handler: (action: "pause" | "resume" | "stop") => void): void {
    this.actionHandler = handler;
  }

  private async initActionTypes(): Promise<void> {
    if (!Capacitor.isNativePlatform() || this.isActionRegistered) return;

    try {
      await LocalNotifications.registerActionTypes({
        types: [
          {
            id: "TIMER_ACTIONS",
            actions: [
              { id: "PAUSE_SESSION", title: "⏸ Pause" },
              { id: "RESUME_SESSION", title: "▶ Resume" },
              { id: "STOP_SESSION", title: "⏹ Stop", destructive: true },
            ],
          },
        ],
      });

      LocalNotifications.addListener("localNotificationActionPerformed", (action) => {
        // Security checks: notification ID, valid action whitelist, and 500ms debounce
        if (!action || !action.notification || action.notification.id !== FOREGROUND_TIMER_NOTIF_ID) return;
        if (!VALID_ACTIONS.has(action.actionId)) return;

        const now = Date.now();
        if (now - this.lastActionTimestamp < 500) {
          // Throttled rapid action click
          return;
        }
        this.lastActionTimestamp = now;

        if (this.actionHandler) {
          if (action.actionId === "PAUSE_SESSION") {
            this.actionHandler("pause");
          } else if (action.actionId === "RESUME_SESSION") {
            this.actionHandler("resume");
          } else if (action.actionId === "STOP_SESSION") {
            this.actionHandler("stop");
          }
        }
      });

      this.isActionRegistered = true;
    } catch {
      // Ignored
    }
  }

  public async requestPermission(): Promise<boolean> {
    if (!Capacitor.isNativePlatform()) return false;
    try {
      const status = await LocalNotifications.checkPermissions();
      if (status.display === "granted") return true;
      const req = await LocalNotifications.requestPermissions();
      return req.display === "granted";
    } catch {
      return false;
    }
  }

  private lastBody = "";
  private lastStatus: TimerStatus | null = null;
  private lastUpdateTime = 0;

  public async showOrUpdate(
    status: TimerStatus,
    sessionName: string,
    elapsedSeconds: number
  ): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;

    const statusLabel =
      status === "running"
        ? "Running"
        : status === "paused"
        ? "Paused"
        : status === "break"
        ? "On Break"
        : "Completed";

    const safeSubject = (sessionName || "Study Session").slice(0, 100);
    const title = `📚 Roost Focus Session`;
    const body = `${safeSubject} · Status: ${statusLabel} | Elapsed: ${formatDuration(elapsedSeconds)}`;

    const statusChanged = status !== this.lastStatus;
    const bodyChanged = body !== this.lastBody;
    const now = Date.now();

    // Smart update strategy:
    // 1. Immediate update on status change (e.g. Pause / Resume / Break).
    // 2. Skip update if content has not changed (prevents redundant IPC).
    // 3. Throttle periodic progress updates to at least 5000ms interval.
    if (!statusChanged) {
      if (!bodyChanged) return;
      if (now - this.lastUpdateTime < 5000) return;
    }

    this.lastStatus = status;
    this.lastBody = body;
    this.lastUpdateTime = now;

    try {
      await LocalNotifications.schedule({
        notifications: [
          {
            id: FOREGROUND_TIMER_NOTIF_ID,
            title,
            body,
            channelId: ANDROID_CHANNELS.timer.id,
            ongoing: true, // Native Android persistent status bar notification
            autoCancel: false,
            silent: true,
            actionTypeId: "TIMER_ACTIONS",
            extra: {
              type: "study_timer_foreground",
              deepLink: "/timer",
            },
          },
        ],
      });
    } catch {
      // Ignored
    }
  }

  public async dismiss(): Promise<void> {
    this.lastBody = "";
    this.lastStatus = null;
    this.lastUpdateTime = 0;
    if (!Capacitor.isNativePlatform()) return;
    try {
      await LocalNotifications.cancel({
        notifications: [{ id: FOREGROUND_TIMER_NOTIF_ID }],
      });
    } catch {
      // Ignored
    }
  }

  public async notifyCompleted(sessionName: string, focusSeconds: number): Promise<void> {
    await this.dismiss();
  }
}
