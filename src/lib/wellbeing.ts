import { formatDateKeyInTimezone } from "./date-key";

export interface WellbeingSession {
  started_at: string;
  focus_seconds: number;
  break_seconds: number;
}

export interface PeriodStats {
  focusSeconds: number;
  breakSeconds: number;
  sessionCount: number;
  focusRatio: number;
}

function summarize(rows: WellbeingSession[]): PeriodStats {
  let focusSeconds = 0;
  let breakSeconds = 0;
  for (const r of rows) {
    focusSeconds += r.focus_seconds;
    breakSeconds += r.break_seconds;
  }
  const total = focusSeconds + breakSeconds;
  return {
    focusSeconds,
    breakSeconds,
    sessionCount: rows.length,
    focusRatio: total > 0 ? Math.round((focusSeconds / total) * 100) : 0,
  };
}

export function computeWellbeingStats(
  sessions: WellbeingSession[],
  now: Date,
  timeZone: string
) {
  const todayKey = formatDateKeyInTimezone(now, timeZone);
  const monthPrefix = todayKey.slice(0, 7);

  // Compute last 7 local date keys
  const last7Keys = new Set<string>();
  for (let i = 0; i < 7; i++) {
    last7Keys.add(formatDateKeyInTimezone(new Date(now.getTime() - i * 86_400_000), timeZone));
  }

  // Compute Monday-start week keys
  const dow = new Date(`${todayKey}T12:00:00Z`).getUTCDay();
  const daysSinceMon = (dow + 6) % 7;
  const weekKeys = new Set<string>();
  for (let i = 0; i <= daysSinceMon; i++) {
    weekKeys.add(formatDateKeyInTimezone(new Date(now.getTime() - i * 86_400_000), timeZone));
  }

  const todayRows: WellbeingSession[] = [];
  const weekRows: WellbeingSession[] = [];
  const monthRows: WellbeingSession[] = [];
  const last7Rows: WellbeingSession[] = [];
  const byDay = new Map<string, number>();

  for (const s of sessions) {
    const key = formatDateKeyInTimezone(new Date(s.started_at), timeZone);
    byDay.set(key, (byDay.get(key) ?? 0) + s.focus_seconds);
    if (key === todayKey) todayRows.push(s);
    if (weekKeys.has(key)) weekRows.push(s);
    if (key.startsWith(monthPrefix)) monthRows.push(s);
    if (last7Keys.has(key)) last7Rows.push(s);
  }

  return {
    today: summarize(todayRows),
    thisWeek: summarize(weekRows),
    thisMonth: summarize(monthRows),
    last7Days: summarize(last7Rows),
    dailyTotals: Array.from(byDay.entries())
      .map(([date, focusSeconds]) => ({ date, focusSeconds }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}
