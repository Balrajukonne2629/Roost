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

  public async requestPermission(): Promise<boolean> {
    return await this.provider.requestPermission();
  }

  public async startSession(sessionName: string, elapsedSeconds = 0): Promise<void> {
    if (!this.isEnabled) return;
    await this.provider.requestPermission();
    await this.provider.showOrUpdate("running", sessionName, elapsedSeconds);
  }

  public async updateSession(
    status: TimerStatus,
    sessionName: string,
    elapsedSeconds: number
  ): Promise<void> {
    if (!this.isEnabled) return;
    await this.provider.showOrUpdate(status, sessionName, elapsedSeconds);
  }

  public async completeSession(sessionName: string, focusSeconds: number): Promise<void> {
    if (!this.isEnabled) return;
    await this.provider.notifyCompleted(sessionName, focusSeconds);
  }

  public async dismiss(): Promise<void> {
    await this.provider.dismiss();
  }
}

/** Singleton Timer Notification Service instance */
export const timerNotificationService = new TimerNotificationService();
