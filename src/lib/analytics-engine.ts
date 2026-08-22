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
}

/**
 * 1. Query total hours per activity (all-time, this week, this month).
 * Contract: type = "calculation".
 */
export function queryActivityHours(
  userId: string,
  sessions: StudySession[],
  timeframe: "all_time" | "this_week" | "this_month" = "all_time",
  nowMs: number = Date.now()
): HiveQueryResult<ActivityHoursSummary> {
  const dayMs = 24 * 3600 * 1000;
  let rangeStart = 0;
  let timeframeLabel = "all-time";

  if (timeframe === "this_week") {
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

  return {
    type: "calculation",
    status: matchingSessions.length > 0 ? "ok" : "insufficient_data",
    value: {
      activityBreakdown: breakdown,
      totalHours: Number((totalSec / 3600).toFixed(2)),
      totalSeconds: totalSec,
      totalSessions: matchingSessions.length,
    },
    basis: {
      rowCount: matchingSessions.length,
      source: "study_sessions",
      dateRange: rangeStart > 0 ? { start: new Date(rangeStart).toISOString(), end: new Date(nowMs).toISOString() } : undefined,
      description: `Aggregated ${matchingSessions.length} study sessions for user ${userId} across ${timeframeLabel}.`,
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

  const currentWeekSessions = sessions.filter((s) => {
    if (s.user_id !== userId) return false;
    const t = new Date(s.started_at).getTime();
    return t >= currentWeekStart && t <= nowMs;
  });

  const prevWeekSessions = sessions.filter((s) => {
    if (s.user_id !== userId) return false;
    const t = new Date(s.started_at).getTime();
    return t >= previousWeekStart && t < currentWeekStart;
  });

  const totalEvaluated = currentWeekSessions.length + prevWeekSessions.length;

  const curSec = currentWeekSessions.reduce((sum, s) => sum + (s.focus_seconds || 0), 0);
  const prevSec = prevWeekSessions.reduce((sum, s) => sum + (s.focus_seconds || 0), 0);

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


