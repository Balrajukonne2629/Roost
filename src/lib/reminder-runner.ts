import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import type { PlannedReminder } from "./calendar-reminders";

const PENDING_IDS_KEY = "roost:calendar-reminder-ids";
const desktopTimers = new Map<string, ReturnType<typeof setTimeout>>();

function readStoredIds(): number[] {
  try {
    const raw = localStorage.getItem(PENDING_IDS_KEY);
    return raw ? (JSON.parse(raw) as number[]) : [];
  } catch {
    return [];
  }
}

function writeStoredIds(ids: number[]) {
  try {
    localStorage.setItem(PENDING_IDS_KEY, JSON.stringify(ids));
  } catch {
    // ignore storage errors
  }
}

function getTauriInvoke():
  | ((cmd: string, args?: Record<string, unknown>) => Promise<unknown>)
  | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    __TAURI_INTERNALS__?: { invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown> };
  };
  return w.__TAURI_INTERNALS__?.invoke ?? null;
}

export async function syncCalendarReminders(planned: readonly PlannedReminder[]): Promise<void> {
  // Desktop (Tauri): clear previous timers and schedule new ones
  for (const timer of desktopTimers.values()) clearTimeout(timer);
  desktopTimers.clear();

  const tauriInvoke = getTauriInvoke();
  if (tauriInvoke) {
    const now = Date.now();
    for (const item of planned) {
      const delay = item.fireAtMs - now;
      if (delay < 0 || delay > 7 * 86_400_000) continue;
      const timer = setTimeout(() => {
        void tauriInvoke("notify_calendar", { title: item.body }).catch(() => {});
        desktopTimers.delete(item.occurrenceId);
      }, delay);
      desktopTimers.set(item.occurrenceId, timer);
    }
    return;
  }

  // Android (Capacitor): cancel previous IDs, then schedule new ones
  if (Capacitor.isNativePlatform()) {
    try {
      const prevIds = readStoredIds();
      if (prevIds.length > 0) {
        await LocalNotifications.cancel({
          notifications: prevIds.map((id) => ({ id })),
        });
      }
      if (planned.length === 0) {
        writeStoredIds([]);
        return;
      }
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display !== "granted") {
        const req = await LocalNotifications.requestPermissions();
        if (req.display !== "granted") return;
      }
      await LocalNotifications.schedule({
        notifications: planned.map((p) => ({
          id: p.notifId,
          title: p.title,
          body: p.body,
          schedule: { at: new Date(p.fireAtMs) },
        })),
      });
      writeStoredIds(planned.map((p) => p.notifId));
    } catch (err) {
      console.error("Calendar reminder sync failed:", err);
    }
  }
}
