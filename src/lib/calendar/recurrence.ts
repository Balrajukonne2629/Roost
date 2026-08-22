/**
 * Roost Calendar Recurrence Engine
 *
 * Implements bounded, dynamic occurrence expansion for recurring events
 * (daily, weekdays, weekly, monthly, yearly, custom intervals & days,
 * count & end-date limits, exception dates).
 */

export type RecurrenceFrequency = "daily" | "weekdays" | "weekly" | "monthly" | "yearly";

export type WeekDay = "SU" | "MO" | "TU" | "WE" | "TH" | "FR" | "SA";

export const WEEKDAYS: { id: WeekDay; label: string; short: string; index: number }[] = [
  { id: "SU", label: "Sunday",    short: "Sun", index: 0 },
  { id: "MO", label: "Monday",    short: "Mon", index: 1 },
  { id: "TU", label: "Tuesday",   short: "Tue", index: 2 },
  { id: "WE", label: "Wednesday", short: "Wed", index: 3 },
  { id: "TH", label: "Thursday",  short: "Thu", index: 4 },
  { id: "FR", label: "Friday",    short: "Fri", index: 5 },
  { id: "SA", label: "Saturday",  short: "Sat", index: 6 },
];

export const WEEKDAY_MAP: Record<WeekDay, number> = {
  SU: 0,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
};

export const INDEX_TO_WEEKDAY: Record<number, WeekDay> = {
  0: "SU",
  1: "MO",
  2: "TU",
  3: "WE",
  4: "TH",
  5: "FR",
  6: "SA",
};

export interface BaseCalendarEvent {
  id: string;
  creator_id: string;
  title: string;
  description: string | null;
  event_type: string;
  subject: string | null;
  starts_at: string;
  ends_at: string | null;
  color: string;
  location: string | null;
  reminder_minutes: number | null;
  visibility: string;
  recurrence_rule?: RecurrenceFrequency | null;
  recurrence_interval?: number | null;
  recurrence_days?: WeekDay[] | null;
  recurrence_end_date?: string | null;
  recurrence_count?: number | null;
  recurrence_exceptions?: string[] | null;
  created_at?: string;
  updated_at?: string;
  [key: string]: unknown;
}

export interface CalendarEventOccurrence extends BaseCalendarEvent {
  parent_event_id: string;
  is_occurrence: boolean;
  occurrence_date: string; // YYYY-MM-DD
}

function formatDateKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Expands a single event into a list of occurrences bounded by [rangeStart, rangeEnd].
 */
export function expandSingleEvent<T extends BaseCalendarEvent>(
  event: T,
  rangeStart: Date,
  rangeEnd: Date
): CalendarEventOccurrence[] {
  const baseStart = new Date(event.starts_at);
  const baseEnd = event.ends_at ? new Date(event.ends_at) : null;
  const durationMs = baseEnd ? baseEnd.getTime() - baseStart.getTime() : 0;

  const rule = event.recurrence_rule;

  // If one-time event (no recurrence rule)
  if (!rule) {
    const s = baseStart.getTime();
    const e = baseEnd ? baseEnd.getTime() : s;
    if (e >= rangeStart.getTime() && s <= rangeEnd.getTime()) {
      const dateKey = formatDateKey(baseStart);
      return [
        {
          ...event,
          parent_event_id: event.id,
          is_occurrence: false,
          occurrence_date: dateKey,
        },
      ];
    }
    return [];
  }

  const interval = Math.max(1, event.recurrence_interval || 1);
  const selectedDays: WeekDay[] =
    event.recurrence_days && event.recurrence_days.length > 0
      ? event.recurrence_days
      : [INDEX_TO_WEEKDAY[baseStart.getDay()]];

  const seriesEndLimit = event.recurrence_end_date
    ? new Date(event.recurrence_end_date).getTime()
    : Infinity;

  const maxCount = event.recurrence_count ? Math.max(1, event.recurrence_count) : Infinity;
  const exceptionsSet = new Set(event.recurrence_exceptions || []);

  const results: CalendarEventOccurrence[] = [];
  let generatedCount = 0;
  const MAX_SAFETY_ITERATIONS = 500; // Hard ceiling to prevent runaway loops

  const startHours = baseStart.getHours();
  const startMinutes = baseStart.getMinutes();
  const startSeconds = baseStart.getSeconds();

  const rangeStartTime = rangeStart.getTime();
  const rangeEndTime = rangeEnd.getTime();

  if (rule === "daily" || rule === "weekdays") {
    const curr = new Date(baseStart);
    curr.setHours(startHours, startMinutes, startSeconds, 0);

    let safety = 0;
    while (curr.getTime() <= rangeEndTime && curr.getTime() <= seriesEndLimit && generatedCount < maxCount && safety < MAX_SAFETY_ITERATIONS) {
      safety++;
      const dayOfWeek = curr.getDay();
      const isWeekday = dayOfWeek >= 1 && dayOfWeek <= 5;

      if (rule === "daily" || isWeekday) {
        generatedCount++;
        const dateKey = formatDateKey(curr);

        if (!exceptionsSet.has(dateKey)) {
          const occStartTime = curr.getTime();
          const occEndTime = occStartTime + durationMs;

          if (occEndTime >= rangeStartTime && occStartTime <= rangeEndTime) {
            results.push({
              ...event,
              id: `${event.id}:${dateKey}`,
              parent_event_id: event.id,
              is_occurrence: true,
              occurrence_date: dateKey,
              starts_at: new Date(occStartTime).toISOString(),
              ends_at: baseEnd ? new Date(occEndTime).toISOString() : null,
            });
          }
        }
      }

      // Step forward
      curr.setDate(curr.getDate() + (rule === "daily" ? interval : 1));
    }
  } else if (rule === "weekly") {
    const isSingleMatchingDay =
      selectedDays.length === 1 && selectedDays[0] === INDEX_TO_WEEKDAY[baseStart.getDay()];

    if (isSingleMatchingDay) {
      const curr = new Date(baseStart);
      curr.setHours(startHours, startMinutes, startSeconds, 0);
      let safety = 0;

      while (curr.getTime() <= rangeEndTime && curr.getTime() <= seriesEndLimit && generatedCount < maxCount && safety < MAX_SAFETY_ITERATIONS) {
        safety++;
        generatedCount++;
        const dateKey = formatDateKey(curr);

        if (!exceptionsSet.has(dateKey)) {
          const occStartTime = curr.getTime();
          const occEndTime = occStartTime + durationMs;

          if (occEndTime >= rangeStartTime && occStartTime <= rangeEndTime) {
            results.push({
              ...event,
              id: `${event.id}:${dateKey}`,
              parent_event_id: event.id,
              is_occurrence: true,
              occurrence_date: dateKey,
              starts_at: new Date(occStartTime).toISOString(),
              ends_at: baseEnd ? new Date(occEndTime).toISOString() : null,
            });
          }
        }

        curr.setDate(curr.getDate() + (7 * interval));
      }
    } else {
      // Multiple days per week or custom weekdays
      const baseSunday = new Date(baseStart);
      baseSunday.setDate(baseSunday.getDate() - baseSunday.getDay());
      baseSunday.setHours(0, 0, 0, 0);

      let weekOffset = 0;
      let safety = 0;

      while (safety < MAX_SAFETY_ITERATIONS) {
        safety++;
        const currentWeekSunday = new Date(baseSunday);
        currentWeekSunday.setDate(currentWeekSunday.getDate() + (weekOffset * 7));

        if (currentWeekSunday.getTime() > rangeEndTime && currentWeekSunday.getTime() > seriesEndLimit) {
          break;
        }

        // For each weekday in this week
        for (const dayCode of selectedDays) {
          const targetDayIdx = WEEKDAY_MAP[dayCode] ?? 0;
          const occDate = new Date(currentWeekSunday);
          occDate.setDate(occDate.getDate() + targetDayIdx);
          occDate.setHours(startHours, startMinutes, startSeconds, 0);

          // Occurrence must not precede the original base start date
          if (occDate.getTime() < baseStart.getTime() - (60 * 1000)) {
            continue;
          }

          if (occDate.getTime() > seriesEndLimit || generatedCount >= maxCount) {
            break;
          }

          generatedCount++;
          const dateKey = formatDateKey(occDate);

          if (!exceptionsSet.has(dateKey)) {
            const occStartTime = occDate.getTime();
            const occEndTime = occStartTime + durationMs;

            if (occEndTime >= rangeStartTime && occStartTime <= rangeEndTime) {
              results.push({
                ...event,
                id: `${event.id}:${dateKey}`,
                parent_event_id: event.id,
                is_occurrence: true,
                occurrence_date: dateKey,
                starts_at: new Date(occStartTime).toISOString(),
                ends_at: baseEnd ? new Date(occEndTime).toISOString() : null,
              });
            }
          }
        }

        if (generatedCount >= maxCount) break;
        weekOffset += interval;
      }
    }
  } else if (rule === "monthly") {
    const baseDayOfMonth = baseStart.getDate();
    let monthOffset = 0;
    let safety = 0;

    while (safety < MAX_SAFETY_ITERATIONS) {
      safety++;
      const occDate = new Date(baseStart.getFullYear(), baseStart.getMonth() + (monthOffset * interval), 1);
      // Clamp to last day of month if month has fewer days
      const daysInMonth = new Date(occDate.getFullYear(), occDate.getMonth() + 1, 0).getDate();
      const clampedDay = Math.min(baseDayOfMonth, daysInMonth);
      occDate.setDate(clampedDay);
      occDate.setHours(startHours, startMinutes, startSeconds, 0);

      if (occDate.getTime() > rangeEndTime && occDate.getTime() > seriesEndLimit) {
        break;
      }

      if (occDate.getTime() <= seriesEndLimit && generatedCount < maxCount) {
        generatedCount++;
        const dateKey = formatDateKey(occDate);

        if (!exceptionsSet.has(dateKey)) {
          const occStartTime = occDate.getTime();
          const occEndTime = occStartTime + durationMs;

          if (occEndTime >= rangeStartTime && occStartTime <= rangeEndTime) {
            results.push({
              ...event,
              id: `${event.id}:${dateKey}`,
              parent_event_id: event.id,
              is_occurrence: true,
              occurrence_date: dateKey,
              starts_at: new Date(occStartTime).toISOString(),
              ends_at: baseEnd ? new Date(occEndTime).toISOString() : null,
            });
          }
        }
      }

      monthOffset++;
      if (generatedCount >= maxCount) break;
    }
  } else if (rule === "yearly") {
    const baseMonth = baseStart.getMonth();
    const baseDayOfMonth = baseStart.getDate();
    let yearOffset = 0;
    let safety = 0;

    while (safety < MAX_SAFETY_ITERATIONS) {
      safety++;
      const targetYear = baseStart.getFullYear() + (yearOffset * interval);
      const occDate = new Date(targetYear, baseMonth, 1);
      const daysInMonth = new Date(targetYear, baseMonth + 1, 0).getDate();
      const clampedDay = Math.min(baseDayOfMonth, daysInMonth);
      occDate.setDate(clampedDay);
      occDate.setHours(startHours, startMinutes, startSeconds, 0);

      if (occDate.getTime() > rangeEndTime && occDate.getTime() > seriesEndLimit) {
        break;
      }

      if (occDate.getTime() <= seriesEndLimit && generatedCount < maxCount) {
        generatedCount++;
        const dateKey = formatDateKey(occDate);

        if (!exceptionsSet.has(dateKey)) {
          const occStartTime = occDate.getTime();
          const occEndTime = occStartTime + durationMs;

          if (occEndTime >= rangeStartTime && occStartTime <= rangeEndTime) {
            results.push({
              ...event,
              id: `${event.id}:${dateKey}`,
              parent_event_id: event.id,
              is_occurrence: true,
              occurrence_date: dateKey,
              starts_at: new Date(occStartTime).toISOString(),
              ends_at: baseEnd ? new Date(occEndTime).toISOString() : null,
            });
          }
        }
      }

      yearOffset++;
      if (generatedCount >= maxCount) break;
    }
  }

  return results;
}

/**
 * Expands all events into occurrences within the given date range.
 * Returns sorted chronologically by starts_at.
 */
export function expandRecurringEvents<T extends BaseCalendarEvent>(
  events: T[],
  rangeStart: Date,
  rangeEnd: Date
): CalendarEventOccurrence[] {
  const allOccurrences: CalendarEventOccurrence[] = [];

  for (const event of events) {
    const occs = expandSingleEvent(event, rangeStart, rangeEnd);
    allOccurrences.push(...occs);
  }

  return allOccurrences.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}


/**
 * Returns human-friendly text for recurrence configuration.
 */
export function formatRecurrenceLabel(
  rule?: RecurrenceFrequency | null,
  interval: number = 1,
  days?: WeekDay[] | null,
  endDate?: string | null,
  count?: number | null
): string {
  if (!rule) return "Does not repeat";

  let base = "";
  if (rule === "daily") {
    base = interval === 1 ? "Every day" : `Every ${interval} days`;
  } else if (rule === "weekdays") {
    base = "Every weekday (Mon-Fri)";
  } else if (rule === "weekly") {
    if (interval === 1) {
      if (days && days.length > 0) {
        const shortDays = days.map((d) => WEEKDAYS.find((w) => w.id === d)?.short ?? d).join(", ");
        base = `Every week on ${shortDays}`;
      } else {
        base = "Every week";
      }
    } else {
      if (days && days.length > 0) {
        const shortDays = days.map((d) => WEEKDAYS.find((w) => w.id === d)?.short ?? d).join(", ");
        base = `Every ${interval} weeks on ${shortDays}`;
      } else {
        base = `Every ${interval} weeks`;
      }
    }
  } else if (rule === "monthly") {
    base = interval === 1 ? "Every month" : `Every ${interval} months`;
  } else if (rule === "yearly") {
    base = interval === 1 ? "Every year" : `Every ${interval} years`;
  }

  if (endDate) {
    const endFormatted = new Date(endDate).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    base += `, until ${endFormatted}`;
  } else if (count) {
    base += `, ${count} times`;
  }

  return base;
}


/**
 * Returns the next upcoming occurrence after `fromDate` (default now).
 */
export function getNextUpcomingOccurrence<T extends BaseCalendarEvent>(
  event: T,
  fromDate: Date = new Date()
): CalendarEventOccurrence | null {
  const futureRangeEnd = new Date(fromDate.getTime() + 365 * 24 * 60 * 60 * 1000);
  const occs = expandSingleEvent(event, fromDate, futureRangeEnd);
  return occs.find((o) => new Date(o.starts_at).getTime() >= fromDate.getTime()) || null;
}
