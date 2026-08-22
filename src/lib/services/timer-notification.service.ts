/**
 * Timer Notification Manager Service.
 *
 * Keeps notification logic completely isolated from timer logic.
 * Automatically chooses CapacitorTimerNotificationProvider on native Android
 * and WebTimerNotificationProvider on browser.
 */

import { Capacitor } from "@capacitor/core";
import type { ITimerNotificationProvider, TimerStatus } from "./timer-notification-provider.interface";
import { WebTimerNotificationProvider } from "./web-timer-notification.provider";
import { CapacitorTimerNotificationProvider } from "./capacitor-timer-notification.provider";
import { desktopNotificationsService } from "./desktop-notifications.service";

function formatDuration(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  if (h > 0) return `${h}h ${remM}m ${s}s`;
  return `${remM}m ${s}s`;
}

export class TimerNotificationService {
  private provider: ITimerNotificationProvider;
  private isEnabled = true;

  constructor(provider?: ITimerNotificationProvider) {
    if (provider) {
      this.provider = provider;
    } else if (Capacitor.isNativePlatform()) {
      this.provider = new CapacitorTimerNotificationProvider();
    } else {
      this.provider = new WebTimerNotificationProvider();
    }
  }

  /** Inject custom provider or action handler */
  public setProvider(provider: ITimerNotificationProvider): void {
    this.provider = provider;
  }

  public getProvider(): ITimerNotificationProvider {
    return this.provider;
  }

  public setActionHandler(handler: (action: "pause" | "resume" | "stop") => void): void {
    if (this.provider?.setActionHandler) {
      try {
        this.provider.setActionHandler(handler);
      } catch {
        // Ignored
      }
    }
  }

  public async requestPermission(): Promise<boolean> {
    try {
      return await this.provider.requestPermission();
    } catch {
      return false;
    }
  }

  public async startSession(sessionName: string, elapsedSeconds = 0): Promise<void> {
    if (!this.isEnabled) return;
    try {
      await this.provider.requestPermission();
      await this.provider.showOrUpdate("running", sessionName, elapsedSeconds);
    } catch {
      // Ignored
    }
  }

  public async updateSession(
    status: TimerStatus,
    sessionName: string,
    elapsedSeconds: number
  ): Promise<void> {
    if (!this.isEnabled) return;
    try {
      await this.provider.showOrUpdate(status, sessionName, elapsedSeconds);
    } catch {
      // Ignored
    }
  }

  public async completeSession(sessionName: string, focusSeconds: number): Promise<void> {
    if (!this.isEnabled) return;
    try {
      if (desktopNotificationsService.isDesktop()) {
        const title = "Roost · Session Completed 🎉";
        const body = `Great job! You logged ${formatDuration(focusSeconds)} of focus in ${sessionName || "Study Session"}.`;
        await desktopNotificationsService.showNotification(title, body);
      }
      await this.provider.notifyCompleted(sessionName, focusSeconds);
    } catch {
      // Ignored
    }
  }

  public async dismiss(): Promise<void> {
    try {
      await this.provider.dismiss();
    } catch {
      // Ignored
    }
  }
}

/** Singleton Timer Notification Service instance */
export const timerNotificationService = new TimerNotificationService();
