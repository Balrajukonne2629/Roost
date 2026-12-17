import { formatDateKeyInTimezone } from "./date-key";
import type { BaseCalendarEvent, CalendarEventOccurrence } from "./recurrence";

export type CalendarView = "month" | "week" | "day";

const WEEKDAY_SHORT: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  dateKey: string;
  minuteOfDay: number;
  weekdayIndex: number;
}

export function getZonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    weekday: "short",
  }).formatToParts(date);

  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const year = Number(get("year"));
  const month = Number(get("month"));
  const day = Number(get("day"));
  const rawHour = Number(get("hour"));
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(get("minute"));
  const weekdayIndex = WEEKDAY_SHORT[get("weekday")] ?? 0;

  return {
    year,
    month,
    day,
    hour,
    minute,
    dateKey: formatDateKeyInTimezone(date, timeZone),
    minuteOfDay: hour * 60 + minute,
    weekdayIndex,
  };
}

export function addDaysUtc(date: Date, days: number): Date {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

export function getViewWindow(
  view: CalendarView,
  anchor: Date,
  timeZone: string
): { start: Date; end: Date } {
  const parts = getZonedParts(anchor, timeZone);
  const utcMidday = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12, 0, 0));

  if (view === "day") {
    return {
      start: new Date(utcMidday.getTime() - 36 * 3_600_000),
      end: new Date(utcMidday.getTime() + 36 * 3_600_000),
    };
  }
  if (view === "week") {
    const sunday = addDaysUtc(utcMidday, -parts.weekdayIndex);
    return {
      start: new Date(sunday.getTime() - 36 * 3_600_000),
      end: new Date(addDaysUtc(sunday, 7).getTime() + 36 * 3_600_000),
    };
  }
  // month
  const firstOfMonth = new Date(Date.UTC(parts.year, parts.month - 1, 1, 12, 0, 0));
  const lastOfMonth = new Date(Date.UTC(parts.year, parts.month, 0, 12, 0, 0));
  return {
    start: new Date(addDaysUtc(firstOfMonth, -7).getTime()),
    end: new Date(addDaysUtc(lastOfMonth, 7).getTime()),
  };
}

export function buildMonthGrid(
  anchor: Date,
  timeZone: string
): Array<{ dateKey: string; dayNum: number; inMonth: boolean; date: Date }> {
  const parts = getZonedParts(anchor, timeZone);
  const first = new Date(Date.UTC(parts.year, parts.month - 1, 1, 12, 0, 0));
  const firstParts = getZonedParts(first, timeZone);
  const gridStart = addDaysUtc(first, -firstParts.weekdayIndex);

  const cells: Array<{ dateKey: string; dayNum: number; inMonth: boolean; date: Date }> = [];
  for (let i = 0; i < 42; i++) {
    const d = addDaysUtc(gridStart, i);
    const p = getZonedParts(d, timeZone);
    cells.push({
      dateKey: p.dateKey,
      dayNum: p.day,
      inMonth: p.month === parts.month && p.year === parts.year,
      date: d,
    });
  }
  return cells;
}

export function buildWeekDays(
  anchor: Date,
  timeZone: string
): Array<{ dateKey: string; label: string; date: Date }> {
  const parts = getZonedParts(anchor, timeZone);
  const utcMidday = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12, 0, 0));
  const sunday = addDaysUtc(utcMidday, -parts.weekdayIndex);

  return Array.from({ length: 7 }, (_, i) => {
    const d = addDaysUtc(sunday, i);
    const p = getZonedParts(d, timeZone);
    const label = new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
      day: "numeric",
    }).format(d);
    return { dateKey: p.dateKey, label, date: d };
  });
}

export interface DaySegment<T extends BaseCalendarEvent = BaseCalendarEvent> {
  occurrence: CalendarEventOccurrence<T>;
  startMin: number;
  endMin: number;
}

export interface PositionedSegment<T extends BaseCalendarEvent = BaseCalendarEvent>
  extends DaySegment<T> {
  col: number;
  totalCols: number;
}

export function getDaySegments<T extends BaseCalendarEvent>(
  occurrences: readonly CalendarEventOccurrence<T>[],
  dateKey: string,
  timeZone: string
): DaySegment<T>[] {
  const segments: DaySegment<T>[] = [];
  for (const occ of occurrences) {
    const startDate = new Date(occ.starts_at);
    const endDate = occ.ends_at ? new Date(occ.ends_at) : new Date(startDate.getTime() + 3_600_000);
    const sp = getZonedParts(startDate, timeZone);
    const ep = getZonedParts(endDate, timeZone);

    if (sp.dateKey === dateKey && ep.dateKey === dateKey) {
      const startMin = sp.minuteOfDay;
      const endMin = Math.max(startMin + 30, ep.minuteOfDay);
      segments.push({ occurrence: occ, startMin, endMin: Math.min(1440, endMin) });
    } else if (sp.dateKey === dateKey && ep.dateKey > dateKey) {
      segments.push({ occurrence: occ, startMin: sp.minuteOfDay, endMin: 1440 });
    } else if (sp.dateKey < dateKey && ep.dateKey === dateKey) {
      if (ep.minuteOfDay > 0) {
        segments.push({ occurrence: occ, startMin: 0, endMin: Math.max(30, ep.minuteOfDay) });
      }
    } else if (sp.dateKey < dateKey && ep.dateKey > dateKey) {
      segments.push({ occurrence: occ, startMin: 0, endMin: 1440 });
    }
  }
  return segments;
}

export function layoutOverlappingSegments<T extends BaseCalendarEvent>(
  segments: readonly DaySegment<T>[]
): PositionedSegment<T>[] {
  const sorted = [...segments].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  const placed: Array<DaySegment<T> & { col: number }> = [];
  const colEnds: number[] = [];

  for (const seg of sorted) {
    let col = colEnds.findIndex((end) => end <= seg.startMin);
    if (col === -1) {
      col = colEnds.length;
      colEnds.push(seg.endMin);
    } else {
      colEnds[col] = seg.endMin;
    }
    placed.push({ ...seg, col });
  }

  // Compute totalCols per overlapping cluster
  return placed.map((item) => {
    const maxColInOverlap = placed
      .filter((other) => other.startMin < item.endMin && item.startMin < other.endMin)
      .reduce((max, other) => Math.max(max, other.col), item.col);
    return { ...item, totalCols: maxColInOverlap + 1 };
  });
}
