/**
 * Abstraction for Persistent Study Timer Notifications.
 *
 * Designed to allow future native Android/iOS implementations
 * to replace the web implementation seamlessly without changing timer logic.
 */

export type TimerStatus = "running" | "paused" | "break" | "completed";

export interface ITimerNotificationProvider {
  /** Request notification permission from the host environment */
  requestPermission(): Promise<boolean>;

  /** Show or update active persistent timer notification */
  showOrUpdate(
    status: TimerStatus,
    sessionName: string,
    elapsedSeconds: number
  ): Promise<void>;

  /** Dismiss active persistent timer notification */
  dismiss(): Promise<void>;

  /** Display session completion summary notification */
  notifyCompleted(sessionName: string, focusSeconds: number): Promise<void>;

  /** Optional action handler registration for native notification buttons */
  setActionHandler?(handler: (action: "pause" | "resume" | "stop") => void): void;
}
