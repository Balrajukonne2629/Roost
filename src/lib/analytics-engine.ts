import {
  cleanActivityDisplayName,
  getCanonicalActivityName,
  normalizeActivityKey,
  isEquivalentActivity,
} from "./activity-normalization";

export {
  cleanActivityDisplayName,
  getCanonicalActivityName,
  normalizeActivityKey,
  isEquivalentActivity,
};

export interface StudySession {
  id: string;
  user_id: string;
  subject: string;
  started_at: string;
  ended_at: string | null;
  focus_seconds: number;
  break_seconds: number;
  activity_id?: string | null;
  study_activities?: { name: string } | null;
}

export interface ActivityBreakdownItem {
  name: string;
  totalFocusSeconds: number;
  sessionCount: number;
}

export interface PersonalAnalytics {
  todayFocusHours: number;
  weeklyFocusHours: number;
  monthlyFocusHours: number;
  yearlyFocusHours: number;
  totalFocusHours: number;
  longestSessionSeconds: number;
  totalBreakSeconds: number;
  streakDays: number;
  focusRatio: number; // percentage
  averageSessionSeconds: number;
  activityBreakdown: ActivityBreakdownItem[];
}

export interface TeamAnalyticsData {
  todayHours: number;
  weeklyHours: number;
  monthlyHours: number;
  totalHours: number;
  productivityRatio: number; // percentage
  avgSessionSeconds: number;
  longestSessionSeconds: number;
  totalBreakSeconds: number;
  teamStreakDays: number;
  activityBreakdown: ActivityBreakdownItem[];
}

/**
 * Calculates individual streak for a specific user.
 * Definition: Consecutive local calendar days with at least one completed study session.
 */
export function calculateIndividualStreak(userId: string, sessions: StudySession[]): number {
  const userSessions = sessions.filter((s) => s.user_id === userId);
  if (userSessions.length === 0) return 0;

  const dates = new Set<string>();
  for (const s of userSessions) {
    const d = new Date(s.started_at);
    if (!isNaN(d.getTime())) {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      dates.add(`${year}-${month}-${day}`);
    }
  }

  const sortedDates = Array.from(dates).sort().reverse();
  if (sortedDates.length === 0) return 0;

  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(yesterday.getDate()).padStart(2, "0")}`;

  if (sortedDates[0] !== todayStr && sortedDates[0] !== yesterdayStr) {
    return 0;
  }

  let streak = 0;
  let curr = new Date(sortedDates[0]);

  while (true) {
    const currStr = `${curr.getFullYear()}-${String(curr.getMonth() + 1).padStart(2, "0")}-${String(curr.getDate()).padStart(2, "0")}`;
    if (dates.has(currStr)) {
      streak++;
      curr.setDate(curr.getDate() - 1);
    } else {
      break;
    }
  }

  return streak;
}

/**
 * Calculates team streak across active workspace members.
 * Definition: Consecutive local calendar days where every active member has completed at least one session.
 */
export function calculateTeamStreak(activeMemberIds: string[], sessions: StudySession[]): number {
  if (activeMemberIds.length === 0 || sessions.length === 0) return 0;

  const dateUserMap = new Map<string, Set<string>>();
  for (const s of sessions) {
    if (!activeMemberIds.includes(s.user_id)) continue;
    const d = new Date(s.started_at);
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (!dateUserMap.has(dateStr)) {
      dateUserMap.set(dateStr, new Set());
    }
    dateUserMap.get(dateStr)!.add(s.user_id);
  }

  const everyoneStudied = (dateStr: string) => {
    const users = dateUserMap.get(dateStr);
    if (!users) return false;
    return activeMemberIds.every((id) => users.has(id));
  };

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  const yesterday = new Date();
  yesterday.setDate(now.getDate() - 1);
  const yesterdayStr = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(yesterday.getDate()).padStart(2, "0")}`;

  if (!everyoneStudied(todayStr) && !everyoneStudied(yesterdayStr)) {
    return 0;
  }

  let streak = 0;
  let currentDate = everyoneStudied(todayStr) ? now : yesterday;

  while (true) {
    const currentStr = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, "0")}-${String(currentDate.getDate()).padStart(2, "0")}`;
    if (everyoneStudied(currentStr)) {
      streak++;
      currentDate = new Date(currentDate);
      currentDate.setDate(currentDate.getDate() - 1);
    } else {
      break;
    }
  }

  return streak;
}

/**
 * Calculates a specific user's total focus seconds completed local today.
 */
export function calculateTodayFocusSeconds(userId: string, sessions: StudySession[]): number {
  const userSessions = sessions.filter((s) => s.user_id === userId);
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  let total = 0;
  for (const s of userSessions) {
    const d = new Date(s.started_at);
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (dateStr === todayStr) {
      total += s.focus_seconds;
    }
  }
  return total;
}

/**
 * Computes comprehensive PersonalAnalytics for a single user.
 */
export function computePersonalAnalytics(userId: string, sessions: StudySession[]): PersonalAnalytics {
  const userSessions = sessions.filter((s) => s.user_id === userId);
  const now = Date.now();
  const dayMs = 24 * 3600 * 1000;
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  let todayFocusSeconds = 0;
  let weeklyFocusSeconds = 0;
  let monthlyFocusSeconds = 0;
  let yearlyFocusSeconds = 0;
  let totalFocusSeconds = 0;
  let totalBreakSeconds = 0;
  let longestSessionSeconds = 0;
  let sessionCount = 0;

  const byActivity = new Map<string, { name: string; totalFocusSeconds: number; sessionCount: number }>();

  for (const s of userSessions) {
    const t = new Date(s.started_at).getTime();
    const fs = s.focus_seconds ?? 0;
    const bs = s.break_seconds ?? 0;

    totalFocusSeconds += fs;
    totalBreakSeconds += bs;
    sessionCount += 1;
    longestSessionSeconds = Math.max(longestSessionSeconds, fs);

    if (t >= startOfToday.getTime()) todayFocusSeconds += fs;
    if (t >= now - 7 * dayMs) weeklyFocusSeconds += fs;
    if (t >= now - 30 * dayMs) monthlyFocusSeconds += fs;
    if (t >= now - 365 * dayMs) yearlyFocusSeconds += fs;

    const canonicalName = getCanonicalActivityName(s);
    const key = normalizeActivityKey(canonicalName);
    const existing = byActivity.get(key);

    if (existing) {
      existing.totalFocusSeconds += fs;
      existing.sessionCount += 1;
      if (s.study_activities?.name && s.study_activities.name.trim()) {
        existing.name = cleanActivityDisplayName(s.study_activities.name);
      }
    } else {
      byActivity.set(key, {
        name: canonicalName,
        totalFocusSeconds: fs,
        sessionCount: 1,
      });
    }
  }

  const activityBreakdown: ActivityBreakdownItem[] = Array.from(byActivity.values())
    .map((stat) => ({
      name: stat.name,
      totalFocusSeconds: stat.totalFocusSeconds,
      sessionCount: stat.sessionCount,
    }))
    .sort((a, b) => b.totalFocusSeconds - a.totalFocusSeconds);

  const focusRatio = totalFocusSeconds > 0
    ? Math.round((totalFocusSeconds / (totalFocusSeconds + totalBreakSeconds)) * 100)
    : 0;

  const averageSessionSeconds = sessionCount > 0
    ? Math.round(totalFocusSeconds / sessionCount)
    : 0;

  const streakDays = calculateIndividualStreak(userId, sessions);

  return {
    todayFocusHours: todayFocusSeconds / 3600,
    weeklyFocusHours: weeklyFocusSeconds / 3600,
    monthlyFocusHours: monthlyFocusSeconds / 3600,
    yearlyFocusHours: yearlyFocusSeconds / 3600,
    totalFocusHours: totalFocusSeconds / 3600,
    longestSessionSeconds,
    totalBreakSeconds,
    streakDays,
    focusRatio,
    averageSessionSeconds,
    activityBreakdown,
  };
}

/**
 * Computes comprehensive TeamAnalyticsData for the active team.
 */
export function computeTeamAnalytics(activeMemberIds: string[], sessions: StudySession[]): TeamAnalyticsData {
  const now = Date.now();
  const dayMs = 24 * 3600 * 1000;
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  let todayFocusSeconds = 0;
  let weeklyFocusSeconds = 0;
  let monthlyFocusSeconds = 0;
  let totalFocusSeconds = 0;
  let totalBreakSeconds = 0;
  let longestSessionSeconds = 0;
  let totalSessionCount = 0;

  const byActivity = new Map<string, { name: string; totalFocusSeconds: number; sessionCount: number }>();

  for (const s of sessions) {
    if (!activeMemberIds.includes(s.user_id)) continue;
    const t = new Date(s.started_at).getTime();
    const fs = s.focus_seconds ?? 0;
    const bs = s.break_seconds ?? 0;

    totalFocusSeconds += fs;
    totalBreakSeconds += bs;
    totalSessionCount += 1;
    longestSessionSeconds = Math.max(longestSessionSeconds, fs);

    if (t >= startOfToday.getTime()) todayFocusSeconds += fs;
    if (t >= now - 7 * dayMs) weeklyFocusSeconds += fs;
    if (t >= now - 30 * dayMs) monthlyFocusSeconds += fs;

    const canonicalName = getCanonicalActivityName(s);
    const key = normalizeActivityKey(canonicalName);
    const existing = byActivity.get(key);

    if (existing) {
      existing.totalFocusSeconds += fs;
      existing.sessionCount += 1;
      if (s.study_activities?.name && s.study_activities.name.trim()) {
        existing.name = cleanActivityDisplayName(s.study_activities.name);
      }
    } else {
      byActivity.set(key, {
        name: canonicalName,
        totalFocusSeconds: fs,
        sessionCount: 1,
      });
    }
  }

  const activityBreakdown: ActivityBreakdownItem[] = Array.from(byActivity.values())
    .map((stat) => ({
      name: stat.name,
      totalFocusSeconds: stat.totalFocusSeconds,
      sessionCount: stat.sessionCount,
    }))
    .sort((a, b) => b.totalFocusSeconds - a.totalFocusSeconds);

  const productivityRatio = totalFocusSeconds > 0
    ? Math.round((totalFocusSeconds / (totalFocusSeconds + totalBreakSeconds)) * 100)
    : 0;

  const avgSessionSeconds = totalSessionCount > 0
    ? Math.round(totalFocusSeconds / totalSessionCount)
    : 0;

  const teamStreakDays = calculateTeamStreak(activeMemberIds, sessions);

  return {
    todayHours: todayFocusSeconds / 3600,
    weeklyHours: weeklyFocusSeconds / 3600,
    monthlyHours: monthlyFocusSeconds / 3600,
    totalHours: totalFocusSeconds / 3600,
    productivityRatio,
    avgSessionSeconds,
    longestSessionSeconds,
    totalBreakSeconds,
    teamStreakDays,
    activityBreakdown,
  };
}

/**
 * Calculates a member's active session focus time in milliseconds.
 */
export function getMemberSessionMs(m: any, now: number, currentUserId: string, currentBreakStart?: string | null): number {
  const isSessionActive = m.status === "studying" || m.status === "coding" || m.status === "reading" || m.status === "break" || m.status === "paused";
  if (!isSessionActive || !m.session_start) return 0;

  const totalElapsedMs = now - new Date(m.session_start).getTime();
  if (m.user_id === currentUserId) {
    let accumulatedBreakSec = 0;
    if (typeof window !== "undefined") {
      try {
        const val = localStorage.getItem(`roost_break_sec_${m.user_id}`);
        accumulatedBreakSec = val ? parseInt(val, 10) || 0 : 0;
      } catch {}
    }
    const breakStart = currentBreakStart || m.break_start;
    const currentBreakMs = (m.status === "break" || m.status === "paused") && breakStart
      ? Math.max(0, now - new Date(breakStart).getTime())
      : 0;
    return Math.max(0, totalElapsedMs - (accumulatedBreakSec * 1000) - currentBreakMs);
  } else {
    const currentBreakMs = (m.status === "break" || m.status === "paused") && m.break_start
      ? Math.max(0, now - new Date(m.break_start).getTime())
      : 0;
    return Math.max(0, totalElapsedMs - currentBreakMs);
  }
}

/**
 * Computes a member's dynamic today hours, including their active running session focus time if applicable.
 */
export function getMemberCurrentTodayHours(m: any, now: number, currentUserId: string): number {
  let hours = Number(m.today_hours ?? 0);
  const sessionMs = getMemberSessionMs(m, now, currentUserId);
  return hours + (sessionMs / 3600000);
}

export interface TeamMomentum {
  todayHours: number;
  yesterdayHours: number;
  thisWeekHours: number;
  lastWeekHours: number;
  thisMonthHours: number;
  lastMonthHours: number;
  todayVsYesterdayChange: number;
  thisWeekVsLastWeekChange: number;
  thisMonthVsLastMonthChange: number;
}

export function computeTeamMomentum(activeMemberIds: string[], sessions: StudySession[]): TeamMomentum {
  const now = Date.now();
  const dayMs = 24 * 3600 * 1000;
  
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const startOfTodayTime = startOfToday.getTime();
  const startOfYesterdayTime = startOfTodayTime - dayMs;

  let todaySec = 0;
  let yesterdaySec = 0;
  let thisWeekSec = 0;
  let lastWeekSec = 0;
  let thisMonthSec = 0;
  let lastMonthSec = 0;

  for (const s of sessions) {
    if (!activeMemberIds.includes(s.user_id)) continue;
    const t = new Date(s.started_at).getTime();
    const fs = s.focus_seconds ?? 0;

    if (t >= startOfTodayTime) {
      todaySec += fs;
    } else if (t >= startOfYesterdayTime && t < startOfTodayTime) {
      yesterdaySec += fs;
    }

    if (t >= now - 7 * dayMs && t < now) {
      thisWeekSec += fs;
    } else if (t >= now - 14 * dayMs && t < now - 7 * dayMs) {
      lastWeekSec += fs;
    }

    if (t >= now - 30 * dayMs && t < now) {
      thisMonthSec += fs;
    } else if (t >= now - 60 * dayMs && t < now - 30 * dayMs) {
      lastMonthSec += fs;
    }
  }

  const todayHours = todaySec / 3600;
  const yesterdayHours = yesterdaySec / 3600;
  const thisWeekHours = thisWeekSec / 3600;
  const lastWeekHours = lastWeekSec / 3600;
  const thisMonthHours = thisMonthSec / 3600;
  const lastMonthHours = lastMonthSec / 3600;

  const getPercentChange = (current: number, previous: number) => {
    if (previous === 0) return current > 0 ? 100 : 0;
    return Math.round(((current - previous) / previous) * 100);
  };

  return {
    todayHours,
    yesterdayHours,
    thisWeekHours,
    lastWeekHours,
    thisMonthHours,
    lastMonthHours,
    todayVsYesterdayChange: getPercentChange(todayHours, yesterdayHours),
    thisWeekVsLastWeekChange: getPercentChange(thisWeekHours, lastWeekHours),
    thisMonthVsLastMonthChange: getPercentChange(thisMonthHours, lastMonthHours),
  };
}

export interface WeeklyTrendItem {
  weekLabel: string;
  hours: number;
}

export function computeWeeklyTrend(activeMemberIds: string[], sessions: StudySession[], numWeeks = 6): WeeklyTrendItem[] {
  const dayMs = 24 * 3600 * 1000;
  const weekMs = 7 * dayMs;
  const now = Date.now();

  const trends: WeeklyTrendItem[] = [];

  for (let i = numWeeks - 1; i >= 0; i--) {
    const end = now - i * weekMs;
    const start = end - weekMs;

    let weekSec = 0;
    for (const s of sessions) {
      if (!activeMemberIds.includes(s.user_id)) continue;
      const t = new Date(s.started_at).getTime();
      if (t >= start && t < end) {
        weekSec += s.focus_seconds ?? 0;
      }
    }

    const label = i === 0 ? "This Week" : `${i}w ago`;
    trends.push({
      weekLabel: label,
      hours: weekSec / 3600,
    });
  }

  return trends;
}

/**
 * Formats decimal hours into humanized time strings like "1h 25m", "45m", or "0m".
 */
export function formatHumanHours(hours: number): string {
  if (!hours || isNaN(hours) || hours <= 0) return "0m";
  const totalMinutes = Math.round(hours * 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;

  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

// ============================================================================
// HIVE INTELLIGENCE ANALYTICS LAYER (PRD Section 6 / Hive Telemetry Contract)
// Pure query functions. FACTS vs DERIVED vs INSIGHTS separation.
// ============================================================================

export type HiveTelemetryType = "fact" | "calculation" | "insight" | "recommendation";

export interface HiveBasis {
  rowCount: number;
  source: string;
  dateRange?: { start: string; end: string };
  comparisonPoints?: number;
  description: string;
}

export interface HiveQueryResult<T> {
  type: HiveTelemetryType;
  value: T;
  basis: HiveBasis;
  status: "ok" | "insufficient_data";
}

export interface StudyGoalInput {
  id: string;
  user_id: string;
  goal_type: "weekly" | "monthly" | "activity";
  name: string;
  target_hours: number;
  activity_name?: string | null;
  activity_id?: string | null;
  starts_at: string;
  ends_at?: string | null;
  status: "active" | "archived";
}

export interface TodoItemInput {
  id: string;
  creator_id?: string;
  title: string;
  priority: "low" | "medium" | "high";
  status: "todo" | "in_progress" | "done";
  due_date?: string | null;
  activity_id?: string | null;
  completed_at?: string | null;
  created_at?: string | null;
}

export interface TimeWindow {
  startMs: number;
  endMs: number;
}

export interface WindowComparisonEntry<V> {
  valueA: V;
  valueB: V;
  countA: number;
  countB: number;
}

export interface WindowComparison<K extends string | number | symbol, V, T = unknown> {
  byKey: Map<K, WindowComparisonEntry<V>>;
  itemsA: T[];
  itemsB: T[];
  totalCountA: number;
  totalCountB: number;
}

/**
 * Generic shared window comparison primitive.
 * Pure function: divides items into two windows (A and B), groups by keyFn, aggregates by valueFn.
 */
export function compareWindows<T, K extends string | number | symbol, V>(
  items: T[],
  windowA: TimeWindow | ((item: T) => boolean),
  windowB: TimeWindow | ((item: T) => boolean),
  keyFn: (item: T) => K,
  valueFn: (itemsInWindow: T[]) => V,
  getTimeMs?: (item: T) => number
): WindowComparison<K, V, T> {
  const isInWindowA =
    typeof windowA === "function"
      ? windowA
      : (item: T) => {
          const t = getTimeMs
            ? getTimeMs(item)
            : new Date((item as any).started_at || (item as any).timestamp || 0).getTime();
          return t >= windowA.startMs && t <= windowA.endMs;
        };

  const isInWindowB =
    typeof windowB === "function"
      ? windowB
      : (item: T) => {
          const t = getTimeMs
            ? getTimeMs(item)
            : new Date((item as any).started_at || (item as any).timestamp || 0).getTime();
          return t >= windowB.startMs && t < windowB.endMs;
        };

  const itemsA = items.filter(isInWindowA);
  const itemsB = items.filter(isInWindowB);

  const groupedA = new Map<K, T[]>();
  const groupedB = new Map<K, T[]>();
  const allKeys = new Set<K>();

  for (const item of itemsA) {
    const k = keyFn(item);
    allKeys.add(k);
    const list = groupedA.get(k) || [];
    list.push(item);
    groupedA.set(k, list);
  }

  for (const item of itemsB) {
    const k = keyFn(item);
    allKeys.add(k);
    const list = groupedB.get(k) || [];
    list.push(item);
    groupedB.set(k, list);
  }

  const byKey = new Map<K, WindowComparisonEntry<V>>();
  for (const k of allKeys) {
    const inA = groupedA.get(k) || [];
    const inB = groupedB.get(k) || [];
    byKey.set(k, {
      valueA: valueFn(inA),
      valueB: valueFn(inB),
      countA: inA.length,
      countB: inB.length,
    });
  }

  return {
    byKey,
    itemsA,
    itemsB,
    totalCountA: itemsA.length,
    totalCountB: itemsB.length,
  };
}

export interface ActivityHoursSummary {
  activityBreakdown: {
    name: string;
    hours: number;
    seconds: number;
    sessionCount: number;
    percentage: number;
  }[];
  totalHours: number;
  totalSeconds: number;
  totalSessions: number;
  filteredSubject?: {
    name: string;
    hours: number;
    seconds: number;
    sessionCount: number;
    percentage: number;
  } | null;
}

/**
 * 1. Query total hours per activity (all-time, this week, this month, today).
 * Contract: type = "calculation".
 */
export function queryActivityHours(
  userId: string,
  sessions: StudySession[],
  timeframe: "all_time" | "this_week" | "this_month" | "today" = "all_time",
  nowMs: number = Date.now(),
  subjectFilter?: string
): HiveQueryResult<ActivityHoursSummary> {
  const dayMs = 24 * 3600 * 1000;
  let rangeStart = 0;
  let timeframeLabel = "all-time";

  if (timeframe === "today") {
    const startOfToday = new Date(nowMs);
    startOfToday.setHours(0, 0, 0, 0);
    rangeStart = startOfToday.getTime();
    timeframeLabel = "today";
  } else if (timeframe === "this_week") {
    rangeStart = nowMs - 7 * dayMs;
    timeframeLabel = "past 7 days";
  } else if (timeframe === "this_month") {
    rangeStart = nowMs - 30 * dayMs;
    timeframeLabel = "past 30 days";
  }

  const matchingSessions = sessions.filter((s) => {
    if (s.user_id !== userId) return false;
    if (rangeStart > 0) {
      const t = new Date(s.started_at).getTime();
      return t >= rangeStart && t <= nowMs;
    }
    return true;
  });

  const byActivity = new Map<string, { name: string; seconds: number; count: number }>();
  let totalSec = 0;

  for (const s of matchingSessions) {
    const fs = s.focus_seconds || 0;
    totalSec += fs;
    const canon = getCanonicalActivityName(s);
    const key = normalizeActivityKey(canon);
    const existing = byActivity.get(key) || { name: canon, seconds: 0, count: 0 };
    existing.seconds += fs;
    existing.count += 1;
    byActivity.set(key, existing);
  }

  const breakdown = Array.from(byActivity.values())
    .map((item) => ({
      name: item.name,
      hours: Number((item.seconds / 3600).toFixed(2)),
      seconds: item.seconds,
      sessionCount: item.count,
      percentage: totalSec > 0 ? Math.round((item.seconds / totalSec) * 100) : 0,
    }))
    .sort((a, b) => b.seconds - a.seconds);

  let filteredSubject: ActivityHoursSummary["filteredSubject"] = undefined;
  if (subjectFilter) {
    const found = breakdown.find((a) => isEquivalentActivity(a.name, subjectFilter));
    if (found) {
      filteredSubject = found;
    } else {
      filteredSubject = {
        name: subjectFilter,
        hours: 0,
        seconds: 0,
        sessionCount: 0,
        percentage: 0,
      };
    }
  }

  const targetCount = filteredSubject?.sessionCount ?? 0;
  const targetHours = filteredSubject?.hours ?? 0;
  const targetName = filteredSubject?.name || subjectFilter;

  const basisDesc = subjectFilter
    ? `Aggregated ${targetCount} study session${targetCount !== 1 ? "s" : ""} (${targetHours} hrs on ${targetName}) out of ${matchingSessions.length} total sessions for user ${userId} across ${timeframeLabel}.`
    : `Aggregated ${matchingSessions.length} study sessions for user ${userId} across ${timeframeLabel}.`;

  return {
    type: "calculation",
    status: matchingSessions.length > 0 ? "ok" : "insufficient_data",
    value: {
      activityBreakdown: breakdown,
      totalHours: Number((totalSec / 3600).toFixed(2)),
      totalSeconds: totalSec,
      totalSessions: matchingSessions.length,
      filteredSubject,
    },
    basis: {
      rowCount: subjectFilter ? targetCount : matchingSessions.length,
      source: "study_sessions",
      dateRange: rangeStart > 0 ? { start: new Date(rangeStart).toISOString(), end: new Date(nowMs).toISOString() } : undefined,
      description: basisDesc,
    },
  };
}

export interface SubjectFocusExtremes {
  mostFocused: { name: string; hours: number; sessionCount: number } | null;
  leastFocused: { name: string; hours: number; sessionCount: number } | null;
  spreadHours: number;
  distinctSubjectsCount: number;
}

/**
 * 2. Query least / most focused subject (by duration).
 * Contract: Requires at least 2 distinct subjects to produce an "insight". Otherwise returns "calculation" with insufficient_data.
 */
export function querySubjectFocusExtremes(
  userId: string,
  sessions: StudySession[],
  nowMs: number = Date.now()
): HiveQueryResult<SubjectFocusExtremes> {
  const summary = queryActivityHours(userId, sessions, "all_time", nowMs);
  const items = summary.value.activityBreakdown;

  if (items.length < 2) {
    return {
      type: "calculation",
      status: "insufficient_data",
      value: {
        mostFocused: items[0] ? { name: items[0].name, hours: items[0].hours, sessionCount: items[0].sessionCount } : null,
        leastFocused: items[0] ? { name: items[0].name, hours: items[0].hours, sessionCount: items[0].sessionCount } : null,
        spreadHours: 0,
        distinctSubjectsCount: items.length,
      },
      basis: {
        rowCount: summary.basis.rowCount,
        source: "study_sessions",
        comparisonPoints: items.length,
        description: `Subject focus extreme analysis requires at least 2 distinct subjects. Found ${items.length}.`,
      },
    };
  }

  const most = items[0];
  const least = items[items.length - 1];
  const spread = Number((most.hours - least.hours).toFixed(2));

  return {
    type: "insight",
    status: "ok",
    value: {
      mostFocused: { name: most.name, hours: most.hours, sessionCount: most.sessionCount },
      leastFocused: { name: least.name, hours: least.hours, sessionCount: least.sessionCount },
      spreadHours: spread,
      distinctSubjectsCount: items.length,
    },
    basis: {
      rowCount: summary.basis.rowCount,
      source: "study_sessions",
      comparisonPoints: items.length,
      description: `Compared ${items.length} distinct subjects. Most focused is ${most.name} (${most.hours}h), least is ${least.name} (${least.hours}h).`,
    },
  };
}

export interface WeekOverWeekConsistency {
  currentWeekHours: number;
  previousWeekHours: number;
  currentWeekSessions: number;
  previousWeekSessions: number;
  durationDeltaHours: number;
  durationDeltaPercent: number;
  sessionCountDelta: number;
  velocityTrend: "increasing" | "decreasing" | "stable";
}

/**
 * 3. Query week-over-week consistency (session count + duration delta).
 * Contract: Requires data in 2 distinct week comparison windows to emit an "insight".
 */
export function queryWeekOverWeekConsistency(
  userId: string,
  sessions: StudySession[],
  nowMs: number = Date.now()
): HiveQueryResult<WeekOverWeekConsistency> {
  const dayMs = 24 * 3600 * 1000;
  const currentWeekStart = nowMs - 7 * dayMs;
  const previousWeekStart = nowMs - 14 * dayMs;

  const userSessions = sessions.filter((s) => s.user_id === userId);

  const comparison = compareWindows(
    userSessions,
    { startMs: currentWeekStart, endMs: nowMs },
    { startMs: previousWeekStart, endMs: currentWeekStart },
    () => "total",
    (items) => items.reduce((sum, s) => sum + (s.focus_seconds || 0), 0)
  );

  const currentWeekSessions = comparison.itemsA;
  const prevWeekSessions = comparison.itemsB;
  const totalEvaluated = comparison.totalCountA + comparison.totalCountB;

  const totalEntry = comparison.byKey.get("total");
  const curSec = totalEntry?.valueA || 0;
  const prevSec = totalEntry?.valueB || 0;

  const curHours = Number((curSec / 3600).toFixed(2));
  const prevHours = Number((prevSec / 3600).toFixed(2));
  const deltaHours = Number((curHours - prevHours).toFixed(2));
  const sessionDelta = currentWeekSessions.length - prevWeekSessions.length;

  let deltaPct = 0;
  if (prevHours > 0) {
    deltaPct = Math.round(((curHours - prevHours) / prevHours) * 100);
  } else if (curHours > 0) {
    deltaPct = 100;
  }

  let trend: "increasing" | "decreasing" | "stable" = "stable";
  if (deltaHours > 0.5) trend = "increasing";
  else if (deltaHours < -0.5) trend = "decreasing";

  const hasBothDataPoints = currentWeekSessions.length > 0 && prevWeekSessions.length > 0;

  return {
    type: hasBothDataPoints ? "insight" : "calculation",
    status: totalEvaluated >= 2 ? "ok" : "insufficient_data",
    value: {
      currentWeekHours: curHours,
      previousWeekHours: prevHours,
      currentWeekSessions: currentWeekSessions.length,
      previousWeekSessions: prevWeekSessions.length,
      durationDeltaHours: deltaHours,
      durationDeltaPercent: deltaPct,
      sessionCountDelta: sessionDelta,
      velocityTrend: trend,
    },
    basis: {
      rowCount: totalEvaluated,
      source: "study_sessions",
      comparisonPoints: (currentWeekSessions.length > 0 ? 1 : 0) + (prevWeekSessions.length > 0 ? 1 : 0),
      dateRange: { start: new Date(previousWeekStart).toISOString(), end: new Date(nowMs).toISOString() },
      description: `Evaluated current 7d (${curHours}h, ${currentWeekSessions.length} sessions) vs prior 7d (${prevHours}h, ${prevWeekSessions.length} sessions).`,
    },
  };
}

export interface GoalProgressItem {
  goalId: string;
  name: string;
  goalType: string;
  targetHours: number;
  actualHours: number;
  progressPercent: number;
  remainingHours: number;
  isCompleted: boolean;
}

export interface GoalProgressSummary {
  goals: GoalProgressItem[];
  totalActiveGoals: number;
  completedGoalsCount: number;
}

/**
 * 4. Query goal progress (actual vs target, using existing study_goals).
 * Contract: type = "calculation".
 */
export function queryGoalProgress(
  userId: string,
  goals: StudyGoalInput[],
  sessions: StudySession[],
  nowMs: number = Date.now()
): HiveQueryResult<GoalProgressSummary> {
  const activeGoals = goals.filter((g) => g.user_id === userId && g.status === "active");
  const dayMs = 24 * 3600 * 1000;

  const results: GoalProgressItem[] = activeGoals.map((g) => {
    let windowStart = new Date(g.starts_at).getTime();
    if (g.goal_type === "weekly") {
      windowStart = Math.max(windowStart, nowMs - 7 * dayMs);
    } else if (g.goal_type === "monthly") {
      windowStart = Math.max(windowStart, nowMs - 30 * dayMs);
    }

    const matching = sessions.filter((s) => {
      if (s.user_id !== userId) return false;
      const t = new Date(s.started_at).getTime();
      if (t < windowStart || t > nowMs) return false;

      if (g.goal_type === "activity") {
        if (g.activity_id && s.activity_id) {
          return g.activity_id === s.activity_id;
        }
        const gName = g.activity_name || g.name;
        return isEquivalentActivity(getCanonicalActivityName(s), gName);
      }
      return true;
    });

    const actualSec = matching.reduce((sum, s) => sum + (s.focus_seconds || 0), 0);
    const actualH = Number((actualSec / 3600).toFixed(2));
    const targetH = Number(g.target_hours);
    const percent = targetH > 0 ? Math.min(100, Math.round((actualH / targetH) * 100)) : 0;
    const remaining = Math.max(0, Number((targetH - actualH).toFixed(2)));

    return {
      goalId: g.id,
      name: g.name,
      goalType: g.goal_type,
      targetHours: targetH,
      actualHours: actualH,
      progressPercent: percent,
      remainingHours: remaining,
      isCompleted: actualH >= targetH,
    };
  });

  const completedCount = results.filter((r) => r.isCompleted).length;

  return {
    type: "calculation",
    status: activeGoals.length > 0 ? "ok" : "insufficient_data",
    value: {
      goals: results,
      totalActiveGoals: activeGoals.length,
      completedGoalsCount: completedCount,
    },
    basis: {
      rowCount: activeGoals.length + sessions.length,
      source: "study_goals UNION study_sessions",
      description: `Evaluated ${activeGoals.length} active goals against ${sessions.length} recorded sessions for user ${userId}.`,
    },
  };
}

export interface PendingTaskSummary {
  totalPending: number;
  highPriorityCount: number;
  mediumPriorityCount: number;
  lowPriorityCount: number;
  overdueCount: number;
  dueSoonCount: number; // due within 72h
  tasks: {
    id: string;
    title: string;
    priority: "high" | "medium" | "low";
    dueDate: string | null;
    isOverdue: boolean;
  }[];
}

/**
 * 5. Query pending task summary.
 * Contract: type = "fact".
 */
export function queryPendingTaskSummary(
  userId: string,
  todos: TodoItemInput[],
  nowMs: number = Date.now()
): HiveQueryResult<PendingTaskSummary> {
  const pending = todos.filter((t) => {
    if (t.status === "done") return false;
    if (t.creator_id && t.creator_id !== userId) return false;
    return true;
  });

  const priorityOrder = { high: 1, medium: 2, low: 3 };
  let highCount = 0;
  let medCount = 0;
  let lowCount = 0;
  let overdueCount = 0;
  let dueSoonCount = 0;

  const taskList = pending.map((t) => {
    if (t.priority === "high") highCount++;
    else if (t.priority === "medium") medCount++;
    else lowCount++;

    let isOverdue = false;
    if (t.due_date) {
      const dueTime = new Date(t.due_date).getTime();
      if (dueTime < nowMs) {
        overdueCount++;
        isOverdue = true;
      } else if (dueTime - nowMs <= 72 * 3600 * 1000) {
        dueSoonCount++;
      }
    }

    return {
      id: t.id,
      title: t.title,
      priority: t.priority,
      dueDate: t.due_date ?? null,
      isOverdue,
    };
  }).sort((a, b) => {
    const pDiff = (priorityOrder[a.priority] || 3) - (priorityOrder[b.priority] || 3);
    if (pDiff !== 0) return pDiff;
    if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    if (a.dueDate) return -1;
    if (b.dueDate) return 1;
    return a.title.localeCompare(b.title);
  });

  return {
    type: "fact",
    status: pending.length > 0 ? "ok" : "insufficient_data",
    value: {
      totalPending: pending.length,
      highPriorityCount: highCount,
      mediumPriorityCount: medCount,
      lowPriorityCount: lowCount,
      overdueCount,
      dueSoonCount,
      tasks: taskList,
    },
    basis: {
      rowCount: pending.length,
      source: "todos",
      description: `Filtered ${pending.length} pending tasks for user ${userId}.`,
    },
  };
}

export interface CalendarEventInput {
  id: string;
  user_id?: string;
  title: string;
  start_time: string;
  end_time: string;
}

export interface DailyBucket {
  date: string; // YYYY-MM-DD
  focusHours: number;
  focusSeconds: number;
  sessionsCount: number;
  tasksCompletedCount: number;
  eventsCount: number;
}

export interface RecapSummaryValue {
  timeframe: "day" | "week" | "month";
  rangeStart: string;
  rangeEnd: string;
  totalFocusHours: number;
  totalFocusSeconds: number;
  totalSessions: number;
  tasksCompletedCount: number;
  legacyCompletedTasksCount: number;
  eventsAttendedCount: number;
  peakFocusDay: { date: string; focusHours: number } | null;
  dailyBuckets: DailyBucket[];
  topActivities: { name: string; hours: number; percentage: number }[];
}

/**
 * 6. Query multi-entity recap summary (day, week, month).
 * Contract: type = "calculation".
 */
export function queryRecapSummary(
  userId: string,
  sessions: StudySession[],
  todos: TodoItemInput[] = [],
  calendarEvents: CalendarEventInput[] = [],
  range: "day" | "week" | "month" = "week",
  nowMs: number = Date.now()
): HiveQueryResult<RecapSummaryValue> {
  const dayMs = 24 * 3600 * 1000;
  let rangeStartMs = nowMs - 7 * dayMs;
  let rangeLabel = "past 7 days";

  if (range === "day") {
    rangeStartMs = nowMs - dayMs;
    rangeLabel = "past 24 hours";
  } else if (range === "month") {
    rangeStartMs = nowMs - 30 * dayMs;
    rangeLabel = "past 30 days";
  }

  // Filter study sessions
  const matchingSessions = sessions.filter((s) => {
    if (s.user_id !== userId) return false;
    const t = new Date(s.started_at).getTime();
    return t >= rangeStartMs && t <= nowMs;
  });

  // Filter completed tasks
  let rangeCompletedTasks = 0;
  let legacyCompletedTasks = 0;
  const tasksByDay = new Map<string, number>();

  for (const t of todos) {
    if (t.creator_id && t.creator_id !== userId) continue;
    if (t.status === "done") {
      if (t.completed_at) {
        const cTime = new Date(t.completed_at).getTime();
        if (cTime >= rangeStartMs && cTime <= nowMs) {
          rangeCompletedTasks++;
          const dayKey = t.completed_at.slice(0, 10);
          tasksByDay.set(dayKey, (tasksByDay.get(dayKey) || 0) + 1);
        }
      } else {
        legacyCompletedTasks++;
      }
    }
  }

  // Filter calendar events
  const matchingEvents = calendarEvents.filter((e) => {
    if (e.user_id && e.user_id !== userId) return false;
    const sTime = new Date(e.start_time).getTime();
    return sTime >= rangeStartMs && sTime <= nowMs;
  });

  const eventsByDay = new Map<string, number>();
  for (const e of matchingEvents) {
    const dayKey = e.start_time.slice(0, 10);
    eventsByDay.set(dayKey, (eventsByDay.get(dayKey) || 0) + 1);
  }

  // Multi-entity daily buckets
  const bucketsByDay = new Map<string, { seconds: number; sessions: number }>();
  const byActivity = new Map<string, number>();
  let totalFocusSec = 0;

  for (const s of matchingSessions) {
    const fs = s.focus_seconds || 0;
    totalFocusSec += fs;
    const dayKey = s.started_at.slice(0, 10);
    const cur = bucketsByDay.get(dayKey) || { seconds: 0, sessions: 0 };
    cur.seconds += fs;
    cur.sessions += 1;
    bucketsByDay.set(dayKey, cur);

    const canon = getCanonicalActivityName(s);
    const key = normalizeActivityKey(canon);
    byActivity.set(key, (byActivity.get(key) || 0) + fs);
  }

  // Assemble distinct date keys across sessions, tasks, and events
  const allDays = new Set<string>([
    ...bucketsByDay.keys(),
    ...tasksByDay.keys(),
    ...eventsByDay.keys(),
  ]);

  const dailyBuckets: DailyBucket[] = Array.from(allDays)
    .sort()
    .map((day) => {
      const sInfo = bucketsByDay.get(day) || { seconds: 0, sessions: 0 };
      return {
        date: day,
        focusHours: Number((sInfo.seconds / 3600).toFixed(2)),
        focusSeconds: sInfo.seconds,
        sessionsCount: sInfo.sessions,
        tasksCompletedCount: tasksByDay.get(day) || 0,
        eventsCount: eventsByDay.get(day) || 0,
      };
    });

  let peakDay: { date: string; focusHours: number } | null = null;
  for (const b of dailyBuckets) {
    if (!peakDay || b.focusHours > peakDay.focusHours) {
      if (b.focusHours > 0) {
        peakDay = { date: b.date, focusHours: b.focusHours };
      }
    }
  }

  const topActivities = Array.from(byActivity.entries())
    .map(([name, sec]) => ({
      name,
      hours: Number((sec / 3600).toFixed(2)),
      percentage: totalFocusSec > 0 ? Math.round((sec / totalFocusSec) * 100) : 0,
    }))
    .sort((a, b) => b.hours - a.hours);

  const hasSufficientData = matchingSessions.length > 0 || rangeCompletedTasks > 0;

  return {
    type: "calculation",
    status: hasSufficientData ? "ok" : "insufficient_data",
    value: {
      timeframe: range,
      rangeStart: new Date(rangeStartMs).toISOString(),
      rangeEnd: new Date(nowMs).toISOString(),
      totalFocusHours: Number((totalFocusSec / 3600).toFixed(2)),
      totalFocusSeconds: totalFocusSec,
      totalSessions: matchingSessions.length,
      tasksCompletedCount: rangeCompletedTasks,
      legacyCompletedTasksCount: legacyCompletedTasks,
      eventsAttendedCount: matchingEvents.length,
      peakFocusDay: peakDay,
      dailyBuckets,
      topActivities,
    },
    basis: {
      rowCount: matchingSessions.length + rangeCompletedTasks + matchingEvents.length,
      source: "study_sessions UNION todos UNION calendar_events",
      dateRange: { start: new Date(rangeStartMs).toISOString(), end: new Date(nowMs).toISOString() },
      description: `Aggregated ${matchingSessions.length} sessions, ${rangeCompletedTasks} completed tasks, and ${matchingEvents.length} events for user ${userId} across ${rangeLabel}.`,
    },
  };
}
// ============================================================================
// HIVE INTELLIGENCE — ITEM 2 INTENTS (streak, focus_ratio, calendar_events, today_session_list)
// ============================================================================

export interface StreakValue {
  streakDays: number;
}

/**
 * 7. Query individual study streak (consecutive calendar days with ≥1 session).
 * Wraps calculateIndividualStreak. Contract: type = "fact".
 */
export function queryStreak(
  userId: string,
  sessions: StudySession[],
  nowMs: number = Date.now()
): HiveQueryResult<StreakValue> {
  void nowMs; // not used — streak is calendar-date based, not rolling window
  const userSessions = sessions.filter((s) => s.user_id === userId);
  const streakDays = calculateIndividualStreak(userId, sessions);
  return {
    type: "fact",
    status: userSessions.length > 0 ? "ok" : "insufficient_data",
    value: { streakDays },
    basis: {
      rowCount: userSessions.length,
      source: "study_sessions",
      description: `Current consecutive study streak: ${streakDays} day${streakDays !== 1 ? "s" : ""}. Computed from ${userSessions.length} sessions for user ${userId}.`,
    },
  };
}

export interface FocusRatioValue {
  focusRatio: number;        // 0–100 percentage
  totalFocusSeconds: number;
  totalBreakSeconds: number;
  totalSessions: number;
}

/**
 * 8. Query focus efficiency ratio (focus / (focus + break) × 100).
 * Wraps computePersonalAnalytics. Contract: type = "calculation".
 */
export function queryFocusRatio(
  userId: string,
  sessions: StudySession[],
  nowMs: number = Date.now()
): HiveQueryResult<FocusRatioValue> {
  const pa = computePersonalAnalytics(userId, sessions);
  const totalFocusSec = Math.round(pa.totalFocusHours * 3600);
  const totalBreakSec = pa.totalBreakSeconds;
  void nowMs;
  return {
    type: "calculation",
    status: totalFocusSec > 0 ? "ok" : "insufficient_data",
    value: {
      focusRatio: pa.focusRatio,
      totalFocusSeconds: totalFocusSec,
      totalBreakSeconds: totalBreakSec,
      totalSessions: sessions.filter((s) => s.user_id === userId).length,
    },
    basis: {
      rowCount: sessions.filter((s) => s.user_id === userId).length,
      source: "study_sessions",
      description: `All-time focus ratio: ${pa.focusRatio}% (${formatHumanHours(pa.totalFocusHours)} focus vs ${formatHumanHours(totalBreakSec / 3600)} break).`,
    },
  };
}

export interface CalendarEventSummaryItem {
  id: string;
  title: string;
  startTime: string;
  endTime: string;
}

export interface CalendarEventSummaryValue {
  timeframe: "today" | "this_week" | "this_month";
  events: CalendarEventSummaryItem[];
  totalCount: number;
}

/**
 * 9. Query upcoming calendar events filtered by timeframe.
 * Contract: type = "fact".
 */
export function queryCalendarEvents(
  calendarEvents: CalendarEventInput[],
  timeframe: "today" | "this_week" | "this_month" = "this_week",
  nowMs: number = Date.now()
): HiveQueryResult<CalendarEventSummaryValue> {
  const dayMs = 24 * 3600 * 1000;
  let windowEnd = nowMs + 7 * dayMs;
  let label = "next 7 days";
  if (timeframe === "today") {
    // end of today
    const endOfDay = new Date(nowMs);
    endOfDay.setHours(23, 59, 59, 999);
    windowEnd = endOfDay.getTime();
    label = "today";
  } else if (timeframe === "this_month") {
    windowEnd = nowMs + 30 * dayMs;
    label = "next 30 days";
  }

  const matching = calendarEvents.filter((e) => {
    const t = new Date(e.start_time).getTime();
    return t >= nowMs && t <= windowEnd;
  });

  const events: CalendarEventSummaryItem[] = matching
    .sort((a, b) => a.start_time.localeCompare(b.start_time))
    .map((e) => ({ id: e.id, title: e.title, startTime: e.start_time, endTime: e.end_time }));

  return {
    type: "fact",
    status: events.length > 0 ? "ok" : "insufficient_data",
    value: { timeframe, events, totalCount: events.length },
    basis: {
      rowCount: events.length,
      source: "calendar_events",
      dateRange: { start: new Date(nowMs).toISOString(), end: new Date(windowEnd).toISOString() },
      description: `Found ${events.length} upcoming calendar event${events.length !== 1 ? "s" : ""} in ${label}.`,
    },
  };
}

export interface TodaySessionItem {
  id: string;
  subject: string;
  startedAt: string;
  focusSeconds: number;
}

export interface TodaySessionListValue {
  sessions: TodaySessionItem[];
  totalCount: number;
  totalFocusSeconds: number;
  totalFocusHours: number;
}

/**
 * 10. Query today's individual study sessions (list + totals).
 * Contract: type = "fact".
 */
export function queryTodaySessionList(
  userId: string,
  sessions: StudySession[],
  nowMs: number = Date.now()
): HiveQueryResult<TodaySessionListValue> {
  const startOfToday = new Date(nowMs);
  startOfToday.setHours(0, 0, 0, 0);
  const startOfTodayMs = startOfToday.getTime();

  const todaySessions = sessions.filter((s) => {
    if (s.user_id !== userId) return false;
    return new Date(s.started_at).getTime() >= startOfTodayMs;
  });

  let totalFocusSec = 0;
  const items: TodaySessionItem[] = todaySessions.map((s) => {
    totalFocusSec += s.focus_seconds || 0;
    return {
      id: s.id,
      subject: getCanonicalActivityName(s),
      startedAt: s.started_at,
      focusSeconds: s.focus_seconds || 0,
    };
  });

  return {
    type: "fact",
    status: items.length > 0 ? "ok" : "insufficient_data",
    value: {
      sessions: items,
      totalCount: items.length,
      totalFocusSeconds: totalFocusSec,
      totalFocusHours: Number((totalFocusSec / 3600).toFixed(2)),
    },
    basis: {
      rowCount: items.length,
      source: "study_sessions",
      dateRange: { start: startOfToday.toISOString(), end: new Date(nowMs).toISOString() },
      description: `Found ${items.length} session${items.length !== 1 ? "s" : ""} today for user ${userId}. Total focus: ${formatHumanHours(totalFocusSec / 3600)}.`,
    },
  };
}

export interface DayBreakdownSubjectItem {
  name: string;
  focusSeconds: number;
  sessionCount: number;
  percent: number;
}

export interface DayBreakdownValue {
  date: string;
  totalFocusSeconds: number;
  totalSessions: number;
  breakdown: DayBreakdownSubjectItem[];
}

/**
 * Computes per-subject focus duration and session breakdown for any arbitrary day (e.g. "YYYY-MM-DD" or timestamp).
 */
export function queryDaySessionBreakdown(
  userId: string,
  sessions: StudySession[],
  targetDateStr: string
): DayBreakdownValue {
  const matchingSessions = sessions.filter((s) => {
    if (s.user_id && s.user_id !== userId) return false;
    const sessionDate = new Date(s.started_at);
    const dateKey = `${sessionDate.getFullYear()}-${String(sessionDate.getMonth() + 1).padStart(2, "0")}-${String(sessionDate.getDate()).padStart(2, "0")}`;
    return dateKey === targetDateStr;
  });

  const subjectMap = new Map<string, { seconds: number; count: number }>();
  let totalSec = 0;

  for (const s of matchingSessions) {
    const sec = s.focus_seconds || 0;
    totalSec += sec;
    const name = getCanonicalActivityName(s) || "Untagged";
    const existing = subjectMap.get(name);
    if (existing) {
      existing.seconds += sec;
      existing.count += 1;
    } else {
      subjectMap.set(name, { seconds: sec, count: 1 });
    }
  }

  const breakdown: DayBreakdownSubjectItem[] = Array.from(subjectMap.entries())
    .map(([name, stat]) => ({
      name,
      focusSeconds: stat.seconds,
      sessionCount: stat.count,
      percent: totalSec > 0 ? Math.round((stat.seconds / totalSec) * 100) : 0,
    }))
    .sort((a, b) => b.focusSeconds - a.focusSeconds);

  return {
    date: targetDateStr,
    totalFocusSeconds: totalSec,
    totalSessions: matchingSessions.length,
    breakdown,
  };
}

// ============================================================================
// HIVE INTELLIGENCE — PHASE 2 (Day of Week Pattern & Activity Decline)
// ============================================================================

export interface DayOfWeekBreakdown {
  totalHours: number;
  totalSeconds: number;
  sessionCount: number;
}

export interface DayOfWeekPatternValue {
  mostProductiveDay: string;
  leastProductiveDay: string;
  byDay: Record<string, DayOfWeekBreakdown>;
  activeDaysCount: number;
  historySpanDays: number;
}

/**
 * 11. Query productivity pattern by day of the week.
 * Buckets sessions by weekday, computes totals, and finds most/least productive days.
 * Contract: type = "insight", requires >= 7 days of history to emit "ok".
 */
export function queryDayOfWeekPattern(
  userId: string,
  sessions: StudySession[],
  nowMs: number = Date.now()
): HiveQueryResult<DayOfWeekPatternValue> {
  const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const userSessions = sessions.filter((s) => s.user_id === userId);

  const byDay: Record<string, DayOfWeekBreakdown> = {
    Sunday: { totalHours: 0, totalSeconds: 0, sessionCount: 0 },
    Monday: { totalHours: 0, totalSeconds: 0, sessionCount: 0 },
    Tuesday: { totalHours: 0, totalSeconds: 0, sessionCount: 0 },
    Wednesday: { totalHours: 0, totalSeconds: 0, sessionCount: 0 },
    Thursday: { totalHours: 0, totalSeconds: 0, sessionCount: 0 },
    Friday: { totalHours: 0, totalSeconds: 0, sessionCount: 0 },
    Saturday: { totalHours: 0, totalSeconds: 0, sessionCount: 0 },
  };

  if (userSessions.length === 0) {
    return {
      type: "insight",
      status: "insufficient_data",
      value: {
        mostProductiveDay: "None",
        leastProductiveDay: "None",
        byDay,
        activeDaysCount: 0,
        historySpanDays: 0,
      },
      basis: {
        rowCount: 0,
        source: "study_sessions",
        description: "No study sessions found for user.",
      },
    };
  }

  let earliestMs = nowMs;
  for (const s of userSessions) {
    const t = new Date(s.started_at).getTime();
    if (!isNaN(t) && t < earliestMs) earliestMs = t;
  }

  const historySpanDays = Math.max(1, Math.round((nowMs - earliestMs) / (24 * 3600 * 1000)));

  // Use compareWindows to group sessions by day-of-week
  const comparison = compareWindows(
    userSessions,
    () => true,
    () => false,
    (s) => weekdays[new Date(s.started_at).getDay()] || "Monday",
    (itemsInDay) => {
      const sec = itemsInDay.reduce((sum, s) => sum + (s.focus_seconds || 0), 0);
      return {
        totalSeconds: sec,
        totalHours: Number((sec / 3600).toFixed(2)),
        sessionCount: itemsInDay.length,
      };
    }
  );

  let activeDaysCount = 0;
  for (const day of weekdays) {
    const entry = comparison.byKey.get(day);
    if (entry && entry.valueA) {
      byDay[day] = entry.valueA;
      if (entry.valueA.totalSeconds > 0) activeDaysCount++;
    }
  }

  let mostDay = weekdays[0];
  let maxSec = -1;
  let leastDay = weekdays[0];
  let minSec = Infinity;

  for (const day of weekdays) {
    const sec = byDay[day].totalSeconds;
    if (sec > maxSec) {
      maxSec = sec;
      mostDay = day;
    }
    if (sec < minSec) {
      minSec = sec;
      leastDay = day;
    }
  }

  const isSufficient = historySpanDays >= 7 && activeDaysCount >= 2 && userSessions.length >= 3;

  return {
    type: "insight",
    status: isSufficient ? "ok" : "insufficient_data",
    value: {
      mostProductiveDay: mostDay,
      leastProductiveDay: leastDay,
      byDay,
      activeDaysCount,
      historySpanDays,
    },
    basis: {
      rowCount: userSessions.length,
      source: "study_sessions",
      comparisonPoints: activeDaysCount,
      dateRange: { start: new Date(earliestMs).toISOString(), end: new Date(nowMs).toISOString() },
      description: `Analyzed ${userSessions.length} sessions across ${historySpanDays} days of history. Most productive: ${mostDay} (${byDay[mostDay].totalHours}h), least productive: ${leastDay} (${byDay[leastDay].totalHours}h).`,
    },
  };
}

export interface DecliningActivityItem {
  activityId?: string | null;
  activityName: string;
  daysSinceLastSession: number;
  percentDrop: number;
  currentWeekHours: number;
  previousWeekHours: number;
  currentWeekSessions: number;
  previousWeekSessions: number;
}

export interface ActivityDeclineValue {
  declining: DecliningActivityItem[];
  totalActivitiesTracked: number;
  stableOrGrowingCount: number;
}

/**
 * 12. Query declining study activities (7d vs prior 7d comparison per activity).
 * Flags activities with >50% drop in focus time or zero sessions in recent window despite prior history.
 * Contract: type = "insight".
 */
export function queryActivityDecline(
  userId: string,
  sessions: StudySession[],
  nowMs: number = Date.now()
): HiveQueryResult<ActivityDeclineValue> {
  const dayMs = 24 * 3600 * 1000;
  const currentWeekStart = nowMs - 7 * dayMs;
  const previousWeekStart = nowMs - 14 * dayMs;

  const userSessions = sessions.filter((s) => s.user_id === userId);

  // Map each activity to its latest session timestamp and activity_id across all history
  const latestActivityTimestamp = new Map<string, number>();
  const latestActivityId = new Map<string, string | null>();
  for (const s of userSessions) {
    const name = getCanonicalActivityName(s);
    const actId = s.activity_id || (s as any).study_activities?.id || null;
    const t = new Date(s.started_at).getTime();
    if (!isNaN(t)) {
      const existing = latestActivityTimestamp.get(name) || 0;
      if (t > existing) {
        latestActivityTimestamp.set(name, t);
        if (actId) latestActivityId.set(name, actId);
      }
    }
  }

  // Compare 7d (Window A) vs prior 7d (Window B) grouped by activity name
  const comparison = compareWindows(
    userSessions,
    { startMs: currentWeekStart, endMs: nowMs },
    { startMs: previousWeekStart, endMs: currentWeekStart },
    (s) => getCanonicalActivityName(s),
    (itemsInWindow) => {
      const sec = itemsInWindow.reduce((sum, s) => sum + (s.focus_seconds || 0), 0);
      return {
        seconds: sec,
        hours: Number((sec / 3600).toFixed(2)),
        sessions: itemsInWindow.length,
      };
    }
  );

  const declining: DecliningActivityItem[] = [];
  let stableOrGrowing = 0;

  for (const [activityName, entry] of comparison.byKey.entries()) {
    const curHours = entry.valueA?.hours || 0;
    const prevHours = entry.valueB?.hours || 0;
    const curCount = entry.countA || 0;
    const prevCount = entry.countB || 0;

    const lastSeenMs = latestActivityTimestamp.get(activityName) || nowMs;
    const daysSince = Math.max(0, Math.floor((nowMs - lastSeenMs) / dayMs));

    let percentDrop = 0;
    if (prevHours > 0) {
      if (curHours === 0) {
        percentDrop = 100;
      } else {
        percentDrop = Math.max(0, Math.round(((prevHours - curHours) / prevHours) * 100));
      }
    } else if (prevCount > 0 && curCount === 0) {
      percentDrop = 100;
    }

    // Flag as declining if >50% drop or (0 recent hours while prior had >=0.5h or >=2 sessions)
    const isDeclining =
      percentDrop >= 50 ||
      (curHours === 0 && prevHours >= 0.5) ||
      (curCount === 0 && prevCount >= 2);

    if (isDeclining) {
      declining.push({
        activityId: latestActivityId.get(activityName) || null,
        activityName,
        daysSinceLastSession: daysSince,
        percentDrop,
        currentWeekHours: curHours,
        previousWeekHours: prevHours,
        currentWeekSessions: curCount,
        previousWeekSessions: prevCount,
      });
    } else {
      stableOrGrowing++;
    }
  }

  // Sort declining activities by highest percent drop, then by days since last session
  declining.sort((a, b) => b.percentDrop - a.percentDrop || b.daysSinceLastSession - a.daysSinceLastSession);

  const totalTracked = comparison.byKey.size;
  const isSufficient = userSessions.length >= 2;

  return {
    type: "insight",
    status: isSufficient ? "ok" : "insufficient_data",
    value: {
      declining,
      totalActivitiesTracked: totalTracked,
      stableOrGrowingCount: stableOrGrowing,
    },
    basis: {
      rowCount: userSessions.length,
      source: "study_sessions",
      comparisonPoints: totalTracked,
      dateRange: { start: new Date(previousWeekStart).toISOString(), end: new Date(nowMs).toISOString() },
      description: `Tracked ${totalTracked} subject${totalTracked !== 1 ? "s" : ""} across 14d. Found ${declining.length} declining subject${declining.length !== 1 ? "s" : ""}.`,
    },
  };
}

// ============================================================================
// HIVE INTELLIGENCE — STEP 5 & STEP 6 (Goal Pacing & Task Activity Breakdown)
// ============================================================================

export interface GoalPacingValue {
  goalId: string;
  goalName: string;
  goalType: "weekly" | "monthly" | "activity";
  activityId?: string | null;
  activityName?: string | null;
  targetHours: number;
  actualHours: number;
  hoursRemaining: number;
  daysRemaining: number;
  daysElapsed: number;
  currentPaceHoursPerDay: number;
  requiredPaceHoursPerDay: number;
  onTrack: boolean;
  projectedCompletionHours: number;
  percentComplete: number;
}

export interface AllGoalsPacingValue {
  goals: GoalPacingValue[];
  totalActiveGoals: number;
  onTrackCount: number;
  behindPaceCount: number;
}

/**
 * 13. Query pacing projection for a single study goal.
 * Calculates daily burn rate, projected completion, and whether the user is on track.
 * Contract: type = "calculation".
 */
export function queryGoalPacing(
  goal: StudyGoalInput,
  sessions: StudySession[],
  nowMs: number = Date.now()
): HiveQueryResult<GoalPacingValue> {
  const dayMs = 24 * 3600 * 1000;
  const startsAtMs = new Date(goal.starts_at).getTime() || (nowMs - 7 * dayMs);

  let endsAtMs: number;
  if (goal.ends_at) {
    endsAtMs = new Date(goal.ends_at).getTime();
  } else if (goal.goal_type === "weekly") {
    endsAtMs = startsAtMs + 7 * dayMs;
  } else if (goal.goal_type === "monthly") {
    endsAtMs = startsAtMs + 30 * dayMs;
  } else {
    endsAtMs = startsAtMs + 7 * dayMs;
  }

  const daysElapsed = Math.max(1, Math.ceil((nowMs - startsAtMs) / dayMs));
  const daysRemaining = Math.max(0, Math.ceil((endsAtMs - nowMs) / dayMs));

  // Filter sessions matching user and goal scope
  const matchingSessions = sessions.filter((s) => {
    if (s.user_id !== goal.user_id) return false;
    const t = new Date(s.started_at).getTime();
    if (t < startsAtMs || t > nowMs) return false;
    if (goal.goal_type === "activity") {
      const matchName = goal.activity_name?.toLowerCase();
      const matchId = goal.activity_id;
      const sName = (s.subject || "").toLowerCase();
      const sActId = s.activity_id || (s as any).study_activities?.id;
      return (matchId && sActId === matchId) || (matchName && sName === matchName);
    }
    return true;
  });

  const totalFocusSec = matchingSessions.reduce((sum, s) => sum + (s.focus_seconds || 0), 0);
  const actualHours = Number((totalFocusSec / 3600).toFixed(2));
  const hoursRemaining = Math.max(0, Number((goal.target_hours - actualHours).toFixed(2)));

  const currentPaceHoursPerDay = Number((actualHours / daysElapsed).toFixed(2));
  const requiredPaceHoursPerDay =
    daysRemaining > 0
      ? Number((hoursRemaining / daysRemaining).toFixed(2))
      : hoursRemaining === 0
      ? 0
      : hoursRemaining;

  // On track if goal already achieved, or current pace >= 90% of required daily pace
  const onTrack =
    actualHours >= goal.target_hours ||
    (daysRemaining > 0 && currentPaceHoursPerDay >= requiredPaceHoursPerDay * 0.9);

  const projectedCompletionHours = Number((actualHours + currentPaceHoursPerDay * daysRemaining).toFixed(2));
  const percentComplete = Math.min(100, Math.round((actualHours / goal.target_hours) * 100));

  return {
    type: "calculation",
    status: goal.status === "active" ? "ok" : "insufficient_data",
    value: {
      goalId: goal.id,
      goalName: goal.name,
      goalType: goal.goal_type,
      activityId: goal.activity_id || null,
      activityName: goal.activity_name || null,
      targetHours: goal.target_hours,
      actualHours,
      hoursRemaining,
      daysRemaining,
      daysElapsed,
      currentPaceHoursPerDay,
      requiredPaceHoursPerDay,
      onTrack,
      projectedCompletionHours,
      percentComplete,
    },
    basis: {
      rowCount: matchingSessions.length,
      source: "study_goals JOIN study_sessions",
      dateRange: { start: new Date(startsAtMs).toISOString(), end: new Date(endsAtMs).toISOString() },
      description: `Goal '${goal.name}': ${actualHours}h / ${goal.target_hours}h (${percentComplete}%). Current pace: ${currentPaceHoursPerDay}h/day, required: ${requiredPaceHoursPerDay}h/day (${daysRemaining}d left). ${onTrack ? "On track" : "Behind pace"}.`,
    },
  };
}

/**
 * 13b. Query pacing across all active goals for a user.
 */
export function queryAllGoalsPacing(
  userId: string,
  goals: StudyGoalInput[],
  sessions: StudySession[],
  nowMs: number = Date.now()
): HiveQueryResult<AllGoalsPacingValue> {
  const activeGoals = goals.filter((g) => g.user_id === userId && g.status === "active");
  const pacingList = activeGoals.map((g) => queryGoalPacing(g, sessions, nowMs).value);

  const onTrackCount = pacingList.filter((p) => p.onTrack).length;
  const behindPaceCount = pacingList.length - onTrackCount;

  return {
    type: "calculation",
    status: activeGoals.length > 0 ? "ok" : "insufficient_data",
    value: {
      goals: pacingList,
      totalActiveGoals: activeGoals.length,
      onTrackCount,
      behindPaceCount,
    },
    basis: {
      rowCount: activeGoals.length,
      source: "study_goals",
      description: `Evaluated pacing for ${activeGoals.length} active goal${activeGoals.length !== 1 ? "s" : ""}: ${onTrackCount} on track, ${behindPaceCount} behind pace.`,
    },
  };
}

export interface StaleTaskItem {
  id: string;
  title: string;
  priority: "low" | "medium" | "high";
  activityId?: string | null;
  stalenessDays: number;
  isOverdue: boolean;
  dueDate?: string | null;
}

export interface TaskActivityGroup {
  activityId: string;
  taskCount: number;
  highPriorityCount: number;
  overdueCount: number;
  staleCount: number;
  tasks: StaleTaskItem[];
}

export interface TaskActivityBreakdownValue {
  totalPending: number;
  overdueCount: number;
  stalePendingCount: number;
  byActivity: Record<string, TaskActivityGroup>;
  staleTasks: StaleTaskItem[];
}

/**
 * 14. Query pending tasks grouped by activity and surface staleness.
 * Identifies tasks with no due date created >= 7 days ago, or overdue tasks per activity.
 * Contract: type = "fact".
 */
export function queryTaskActivityBreakdown(
  userId: string,
  todos: TodoItemInput[],
  nowMs: number = Date.now()
): HiveQueryResult<TaskActivityBreakdownValue> {
  const dayMs = 24 * 3600 * 1000;
  const pending = todos.filter((t) => t.status !== "done" && (!t.creator_id || t.creator_id === userId));

  const byActivity: Record<string, TaskActivityGroup> = {};
  const staleTasks: StaleTaskItem[] = [];
  let overdueTotal = 0;

  for (const t of pending) {
    const actKey = t.activity_id || "untagged";
    if (!byActivity[actKey]) {
      byActivity[actKey] = {
        activityId: actKey,
        taskCount: 0,
        highPriorityCount: 0,
        overdueCount: 0,
        staleCount: 0,
        tasks: [],
      };
    }

    let isOverdue = false;
    let stalenessDays = 0;

    if (t.due_date) {
      const dueTime = new Date(t.due_date).getTime();
      if (dueTime < nowMs) {
        isOverdue = true;
        overdueTotal++;
        byActivity[actKey].overdueCount++;
      }
    } else {
      // For tasks with no due date, compute staleness from created_at
      const createdTime = t.created_at ? new Date(t.created_at).getTime() : nowMs;
      stalenessDays = Math.max(0, Math.floor((nowMs - createdTime) / dayMs));
    }

    const isStale = (!t.due_date && stalenessDays >= 7) || isOverdue;

    const item: StaleTaskItem = {
      id: t.id,
      title: t.title,
      priority: t.priority,
      activityId: t.activity_id,
      stalenessDays,
      isOverdue,
      dueDate: t.due_date,
    };

    byActivity[actKey].taskCount++;
    if (t.priority === "high") byActivity[actKey].highPriorityCount++;
    if (isStale) {
      byActivity[actKey].staleCount++;
      staleTasks.push(item);
    }
    byActivity[actKey].tasks.push(item);
  }

  // Sort stale tasks by highest staleness or priority
  const pOrder: Record<string, number> = { high: 1, medium: 2, low: 3 };
  staleTasks.sort((a, b) => {
    if (a.isOverdue && !b.isOverdue) return -1;
    if (!a.isOverdue && b.isOverdue) return 1;
    return (pOrder[a.priority] || 2) - (pOrder[b.priority] || 2) || b.stalenessDays - a.stalenessDays;
  });

  return {
    type: "fact",
    status: pending.length > 0 ? "ok" : "insufficient_data",
    value: {
      totalPending: pending.length,
      overdueCount: overdueTotal,
      stalePendingCount: staleTasks.length,
      byActivity,
      staleTasks,
    },
    basis: {
      rowCount: pending.length,
      source: "todos",
      description: `Analyzed ${pending.length} pending task${pending.length !== 1 ? "s" : ""} across ${Object.keys(byActivity).length} activity bucket${Object.keys(byActivity).length !== 1 ? "s" : ""}. ${overdueTotal} overdue, ${staleTasks.length} stale.`,
    },
  };
}

// ============================================================================
// HIVE INTELLIGENCE — STEP 7 (Cross-Entity Recommendations Engine)
// ============================================================================

export interface RecommendationEngineInputs {
  goalPacing?: AllGoalsPacingValue | GoalPacingValue[];
  activityDecline?: ActivityDeclineValue;
  taskBreakdown?: TaskActivityBreakdownValue;
  subjectExtremes?: SubjectFocusExtremes;
  calendarEvents?: { events: Array<{ title: string; subject?: string | null; start_time?: string; starts_at?: string }> };
  nowMs?: number;
}

export interface RecommendationItem {
  id: string;
  category: "goal_risk" | "stale_task" | "focus_balance" | "calendar_prep" | "pacing_boost";
  title: string;
  actionText: string;
  reason: string;
  priority: "high" | "medium" | "low";
  relatedActivityId?: string | null;
  relatedActivityName?: string | null;
}

export interface RecommendationsValue {
  recommendations: RecommendationItem[];
  totalCount: number;
}

/**
 * 15. Pure cross-entity recommendation engine.
 * Consumes ONLY typed outputs of goalPacing, activityDecline, taskBreakdown, and subjectExtremes.
 * Uses 6 fixed rule pairs and returns 0 recommendations if no condition is met.
 * Contract: type = "recommendation".
 */
export function generateRecommendations(
  inputs: RecommendationEngineInputs
): HiveQueryResult<RecommendationsValue> {
  const recommendations: RecommendationItem[] = [];
  const seenIds = new Set<string>();

  const pushRec = (rec: RecommendationItem) => {
    if (!seenIds.has(rec.id)) {
      seenIds.add(rec.id);
      recommendations.push(rec);
    }
  };

  const goalsList: GoalPacingValue[] = Array.isArray(inputs.goalPacing)
    ? inputs.goalPacing
    : inputs.goalPacing?.goals || [];

  const decliningList = inputs.activityDecline?.declining || [];
  const byActivity = inputs.taskBreakdown?.byActivity || {};
  const extremes = inputs.subjectExtremes;
  const events = inputs.calendarEvents?.events || [];
  const nowMs = inputs.nowMs || Date.now();
  const dayMs = 24 * 3600 * 1000;

  // RULE 1: Goal Behind Pace + Same Activity Declining
  for (const g of goalsList) {
    if (!g.onTrack && g.hoursRemaining > 0) {
      const matchedDecline = decliningList.find((d) => {
        if (g.activityId && d.activityId && g.activityId === d.activityId) return true;
        const gName = (g.activityName || g.goalName).toLowerCase();
        const dName = d.activityName.toLowerCase();
        return gName === dName || gName.includes(dName) || dName.includes(gName);
      });

      if (matchedDecline) {
        pushRec({
          id: `rec-goal-decline-${g.goalId}`,
          category: "goal_risk",
          title: `Goal '${g.goalName}' at risk (${g.percentComplete}% complete)`,
          reason: `Study pace dropped ${matchedDecline.percentDrop}% while requiring ${g.requiredPaceHoursPerDay}h/day to hit target.`,
          actionText: `Schedule a dedicated focus session for ${g.activityName || g.goalName} to recover daily required pace.`,
          priority: "high",
          relatedActivityId: g.activityId || matchedDecline.activityId,
          relatedActivityName: g.activityName || matchedDecline.activityName,
        });
      }
    }
  }

  // RULE 2: Stale Tasks + Activity Has Zero Recent Focus Sessions
  for (const [actKey, group] of Object.entries(byActivity)) {
    if (group.staleCount > 0) {
      const matchedDecline = decliningList.find((d) => {
        if (group.activityId !== "untagged" && d.activityId && group.activityId === d.activityId) return true;
        if (d.activityName.toLowerCase() === actKey.toLowerCase()) return true;
        return false;
      });

      if (matchedDecline && (matchedDecline.currentWeekHours === 0 || matchedDecline.daysSinceLastSession >= 7)) {
        pushRec({
          id: `rec-stale-tasks-${actKey}`,
          category: "stale_task",
          title: `Neglected tasks for ${matchedDecline.activityName}`,
          reason: `${group.staleCount} task${group.staleCount !== 1 ? "s are" : " is"} stale or overdue with 0 hours studied this week.`,
          actionText: `Review and complete pending ${matchedDecline.activityName} tasks before backlog builds up.`,
          priority: "high",
          relatedActivityId: group.activityId !== "untagged" ? group.activityId : matchedDecline.activityId,
          relatedActivityName: matchedDecline.activityName,
        });
      }
    }
  }

  // RULE 3: Upcoming Calendar Event/Exam for Neglected or Declining Subject
  for (const ev of events) {
    const evTimeStr = ev.start_time || ev.starts_at || "";
    const evTime = new Date(evTimeStr).getTime();
    const daysUntil = Math.ceil((evTime - nowMs) / dayMs);

    if (daysUntil >= 0 && daysUntil <= 7) {
      const evSubject = (ev.subject || ev.title || "").toLowerCase();
      const leastName = extremes?.leastFocused?.name;
      const isLeastFocused = leastName && evSubject.includes(leastName.toLowerCase());
      const isDeclining = decliningList.find((d) => evSubject.includes(d.activityName.toLowerCase()));

      if (isLeastFocused || isDeclining) {
        const subName = isLeastFocused ? leastName! : isDeclining!.activityName;
        pushRec({
          id: `rec-cal-neglect-${ev.title.replace(/\s+/g, "-").toLowerCase()}`,
          category: "calendar_prep",
          title: `Upcoming deadline for ${ev.title}`,
          reason: `Event occurs in ${daysUntil} day${daysUntil !== 1 ? "s" : ""}, but ${subName} is currently among your least-focused subjects.`,
          actionText: `Prioritize study blocks for ${subName} leading up to ${ev.title}.`,
          priority: "high",
          relatedActivityName: subName,
        });
      }
    }
  }

  // RULE 4: Weekly Goal Pacing Deficit (Days Remaining <= 3)
  for (const g of goalsList) {
    if (g.goalType === "weekly" && !g.onTrack && g.daysRemaining <= 3 && g.hoursRemaining > 0) {
      pushRec({
        id: `rec-weekly-pacing-${g.goalId}`,
        category: "pacing_boost",
        title: `Weekly goal pace boost needed (${g.goalName})`,
        reason: `${g.hoursRemaining}h remaining with ${g.daysRemaining} day${g.daysRemaining !== 1 ? "s" : ""} left (${g.requiredPaceHoursPerDay}h/day required vs ${g.currentPaceHoursPerDay}h/day actual).`,
        actionText: `Increase daily study time by ${Number((g.requiredPaceHoursPerDay - g.currentPaceHoursPerDay).toFixed(1))}h/day to finish weekly goal on time.`,
        priority: "medium",
        relatedActivityId: g.activityId,
        relatedActivityName: g.activityName,
      });
    }
  }

  // RULE 5: Severe Subject Focus Imbalance (>= 4x difference)
  if (extremes && extremes.mostFocused && extremes.leastFocused) {
    const most = extremes.mostFocused;
    const least = extremes.leastFocused;
    if (most.name !== least.name && most.hours >= 4 * least.hours && least.hours < 1 && most.hours >= 4) {
      pushRec({
        id: `rec-focus-balance-${least.name.toLowerCase()}`,
        category: "focus_balance",
        title: `Rebalance focus: ${least.name}`,
        reason: `${most.name} received ${most.hours}h while ${least.name} only received ${least.hours}h.`,
        actionText: `Dedicate your next study timer to ${least.name} to prevent falling behind.`,
        priority: "low",
        relatedActivityName: least.name,
      });
    }
  }

  // RULE 6: Overdue Task Accumulation
  if (inputs.taskBreakdown && inputs.taskBreakdown.overdueCount >= 3) {
    pushRec({
      id: "rec-overdue-tasks-backlog",
      category: "stale_task",
      title: `${inputs.taskBreakdown.overdueCount} overdue tasks accumulating`,
      reason: `You have ${inputs.taskBreakdown.overdueCount} tasks past their due dates.`,
      actionText: "Spend 15 minutes clearing, completing, or rescheduling overdue tasks.",
      priority: "medium",
    });
  }

  // Sort: high priority first, then medium, then low
  const prioOrder: Record<string, number> = { high: 1, medium: 2, low: 3 };
  recommendations.sort((a, b) => prioOrder[a.priority] - prioOrder[b.priority]);

  const hasData =
    goalsList.length > 0 ||
    decliningList.length > 0 ||
    Object.keys(byActivity).length > 0 ||
    extremes !== undefined;

  return {
    type: "recommendation",
    status: hasData ? "ok" : "insufficient_data",
    value: {
      recommendations,
      totalCount: recommendations.length,
    },
    basis: {
      rowCount: recommendations.length,
      source: "analytics_engine_synthesis",
      description: `Synthesized ${recommendations.length} tailored recommendation${recommendations.length !== 1 ? "s" : ""} across pacing, task, and focus trends.`,
    },
  };
}



