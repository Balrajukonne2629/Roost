import { formatDateKeyInTimezone } from "./date-key";

export type RecurrenceFrequency = "daily" | "weekdays" | "weekly" | "monthly" | "yearly";
export type WeekDay = "SU" | "MO" | "TU" | "WE" | "TH" | "FR" | "SA";

const WEEKDAY_MAP: Record<WeekDay, number> = {
  SU: 0,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
};

const INDEX_TO_WEEKDAY: Record<number, WeekDay> = {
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
  starts_at: string;
  ends_at: string | null;
  recurrence_rule?: RecurrenceFrequency | null;
  recurrence_interval?: number | null;
  recurrence_days?: WeekDay[] | null;
  recurrence_end_date?: string | null;
  recurrence_count?: number | null;
  recurrence_exceptions?: string[] | null;
}

export interface CalendarEventOccurrence<T extends BaseCalendarEvent = BaseCalendarEvent> {
  event: T;
  id: string;
  parent_event_id: string;
  is_occurrence: boolean;
  occurrence_date: string;
  starts_at: string;
  ends_at: string | null;
}

function makeOccurrence<T extends BaseCalendarEvent>(
  event: T,
  occStartMs: number,
  durationMs: number,
  hasEnd: boolean,
  timeZone: string,
  isOccurrence: boolean
): CalendarEventOccurrence<T> {
  const dateKey = formatDateKeyInTimezone(new Date(occStartMs), timeZone);
  return {
    event,
    id: isOccurrence ? `${event.id}:${dateKey}` : event.id,
    parent_event_id: event.id,
    is_occurrence: isOccurrence,
    occurrence_date: dateKey,
    starts_at: new Date(occStartMs).toISOString(),
    ends_at: hasEnd ? new Date(occStartMs + durationMs).toISOString() : null,
  };
}

export function sortWeekDays(days: WeekDay[]): WeekDay[] {
  return [...new Set(days)].sort((a, b) => WEEKDAY_MAP[a] - WEEKDAY_MAP[b]);
}

export function expandSingleEvent<T extends BaseCalendarEvent>(
  event: T,
  rangeStart: Date,
  rangeEnd: Date,
  timeZone: string
): CalendarEventOccurrence<T>[] {
  const baseStart = new Date(event.starts_at);
  const baseEnd = event.ends_at ? new Date(event.ends_at) : null;
  const durationMs = baseEnd ? baseEnd.getTime() - baseStart.getTime() : 0;
  const rangeStartMs = rangeStart.getTime();
  const rangeEndMs = rangeEnd.getTime();

  const rule = event.recurrence_rule;
  if (!rule) {
    const s = baseStart.getTime();
    const e = baseEnd ? baseEnd.getTime() : s;
    if (e >= rangeStartMs && s <= rangeEndMs) {
      return [makeOccurrence(event, s, durationMs, Boolean(baseEnd), timeZone, false)];
    }
    return [];
  }

  const interval = Math.max(1, event.recurrence_interval ?? 1);
  const selectedDays = sortWeekDays(
    event.recurrence_days && event.recurrence_days.length > 0
      ? event.recurrence_days
      : [INDEX_TO_WEEKDAY[baseStart.getUTCDay()]]
  );
  const seriesEndMs = event.recurrence_end_date
    ? new Date(event.recurrence_end_date).getTime()
    : Infinity;
  const maxCount = event.recurrence_count ? Math.max(1, event.recurrence_count) : Infinity;
  const exceptions = new Set(event.recurrence_exceptions ?? []);

  const results: CalendarEventOccurrence<T>[] = [];
  let generatedCount = 0;

  const pushIfInRange = (occMs: number) => {
    const occ = makeOccurrence(event, occMs, durationMs, Boolean(baseEnd), timeZone, true);
    if (exceptions.has(occ.occurrence_date)) return;
    const occEndMs = occMs + durationMs;
    if (occEndMs >= rangeStartMs && occMs <= rangeEndMs) {
      results.push(occ);
    }
  };

  if (rule === "daily" || rule === "weekdays") {
    const stepDays = rule === "daily" ? interval : 1;
    const curr = new Date(baseStart);
    while (curr.getTime() <= rangeEndMs && curr.getTime() <= seriesEndMs && generatedCount < maxCount) {
      const dow = curr.getUTCDay();
      if (rule === "daily" || (dow >= 1 && dow <= 5)) {
        generatedCount++;
        pushIfInRange(curr.getTime());
      }
      curr.setUTCDate(curr.getUTCDate() + stepDays);
    }
    return results;
  }

  if (rule === "weekly") {
    const baseSunday = new Date(baseStart);
    baseSunday.setUTCDate(baseSunday.getUTCDate() - baseSunday.getUTCDay());
    let weekOffset = 0;
    while (generatedCount < maxCount) {
      const weekSundayMs = baseSunday.getTime() + weekOffset * 7 * 86_400_000;
      if (weekSundayMs > rangeEndMs || weekSundayMs > seriesEndMs) break;

      for (const dayCode of selectedDays) {
        const occMs = weekSundayMs + WEEKDAY_MAP[dayCode] * 86_400_000;
        if (occMs < baseStart.getTime()) continue;
        if (occMs > seriesEndMs || generatedCount >= maxCount) break;
        generatedCount++;
        pushIfInRange(occMs);
      }
      weekOffset += interval;
    }
    return results;
  }

  if (rule === "monthly" || rule === "yearly") {
    const baseDay = baseStart.getUTCDate();
    const baseMonth = baseStart.getUTCMonth();
    const baseYear = baseStart.getUTCFullYear();
    const h = baseStart.getUTCHours();
    const m = baseStart.getUTCMinutes();
    const s = baseStart.getUTCSeconds();
    let offset = 0;

    while (generatedCount < maxCount) {
      const targetYear =
        rule === "yearly"
          ? baseYear + offset * interval
          : baseYear + Math.floor((baseMonth + offset * interval) / 12);
      const targetMonth = rule === "yearly" ? baseMonth : (baseMonth + offset * interval) % 12;
      const daysInMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
      const occMs = Date.UTC(targetYear, targetMonth, Math.min(baseDay, daysInMonth), h, m, s);

      if (occMs > rangeEndMs || occMs > seriesEndMs) break;
      generatedCount++;
      pushIfInRange(occMs);
      offset++;
    }
  }

  return results;
}

export function expandRecurringEvents<T extends BaseCalendarEvent>(
  events: T[],
  rangeStart: Date,
  rangeEnd: Date,
  timeZone: string
): CalendarEventOccurrence<T>[] {
  return events
    .flatMap((event) => expandSingleEvent(event, rangeStart, rangeEnd, timeZone))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}

export function getNextUpcomingOccurrence<T extends BaseCalendarEvent>(
  event: T,
  fromDate: Date,
  timeZone: string
): CalendarEventOccurrence<T> | null {
  const futureEnd = new Date(fromDate.getTime() + 365 * 86_400_000);
  const occs = expandSingleEvent(event, fromDate, futureEnd, timeZone);
  return occs.find((o) => new Date(o.starts_at).getTime() >= fromDate.getTime()) ?? null;
}
