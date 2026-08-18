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
