import type { CalendarEventOccurrence } from "./recurrence";

const SEVEN_DAYS_MS = 7 * 86_400_000;
export const DEFAULT_REMINDER_MINUTES = 10;

export interface ReminderEvent {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string | null;
  reminder_minutes: number | null;
}

export interface PlannedReminder {
  notifId: number;
  occurrenceId: string;
  parentEventId: string;
  title: string;
  body: string;
  fireAtMs: number;
}

export function hashNotifId(key: string): number {
  let h = 0;
  for (let i = 0; i < key.length; i++) {
    h = (Math.imul(31, h) + key.charCodeAt(i)) | 0;
  }
  return (Math.abs(h) % 2_000_000_000) + 1;
}

export function planCalendarReminders(
  occurrences: readonly CalendarEventOccurrence<ReminderEvent>[],
  preferences: readonly { type: string; enabled: boolean }[],
  nowMs: number,
  defaultLeadMinutes = DEFAULT_REMINDER_MINUTES
): PlannedReminder[] {
  const pref = preferences.find((p) => p.type === "calendar_reminder");
  if (pref && !pref.enabled) return [];

  const horizonMs = nowMs + SEVEN_DAYS_MS;
  const planned: PlannedReminder[] = [];

  for (const occ of occurrences) {
    const leadMin = occ.event.reminder_minutes ?? defaultLeadMinutes;
    const startsMs = new Date(occ.starts_at).getTime();
    const fireAtMs = startsMs - Math.max(0, leadMin) * 60_000;
    if (fireAtMs < nowMs || fireAtMs > horizonMs) continue;

    planned.push({
      notifId: hashNotifId(occ.id),
      occurrenceId: occ.id,
      parentEventId: occ.parent_event_id,
      title: "Upcoming event",
      body: `${occ.event.title} in ${Math.max(0, leadMin)}m`,
      fireAtMs,
    });
  }

  return planned.sort((a, b) => a.fireAtMs - b.fireAtMs);
}
