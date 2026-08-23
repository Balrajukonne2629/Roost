import {
  queryActivityHours,
  querySubjectFocusExtremes,
  queryWeekOverWeekConsistency,
  queryGoalProgress,
  queryPendingTaskSummary,
  queryRecapSummary,
  queryStreak,
  queryFocusRatio,
  queryCalendarEvents,
  queryTodaySessionList,
  queryDayOfWeekPattern,
  queryActivityDecline,
  queryAllGoalsPacing,
  queryTaskActivityBreakdown,
  generateRecommendations,
  type StudySession,
  type StudyGoalInput,
  type TodoItemInput,
  type CalendarEventInput,
  type HiveQueryResult,
} from "./analytics-engine";

export type HiveIntent =
  | "activity_hours"
  | "subject_extremes"
  | "consistency"
  | "goal_progress"
  | "pending_tasks"
  | "recap"
  | "streak"
  | "focus_ratio"
  | "calendar_events"
  | "today_session_list"
  | "day_pattern"
  | "activity_decline"
  | "goal_pacing"
  | "recommendations"
  | "unsupported_request";

export interface HiveExtractedEntities {
  activityName?: string;
  timeframe?: "today" | "this_week" | "this_month" | "all_time" | "day" | "week" | "month";
}

export interface HiveRouterMatch {
  intent: HiveIntent;
  confidence: number;
  entities: HiveExtractedEntities;
}

export interface HiveRouterContext {
  userId: string;
  sessions: StudySession[];
  todos?: TodoItemInput[];
  calendarEvents?: CalendarEventInput[];
  goals?: StudyGoalInput[];
  nowMs?: number;
}

export interface HiveRouteExecutionResult {
  intent: HiveIntent;
  handled: boolean;
  entities: HiveExtractedEntities;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  result?: HiveQueryResult<any>;
  candidates?: string[];
  message?: string;
}

/**
 * Generates 2-3 smart suggested questions when an intent is only partially matched or ambiguous.
 */
export function generatePartialMatchCandidates(query: string, knownActivities?: string[]): string[] {
  const q = query.trim().toLowerCase();
  const candidates: string[] = [];

  // Check if query mentions a known activity
  let foundAct: string | undefined;
  const acts = knownActivities && knownActivities.length > 0 ? knownActivities : ["DSA", "OS", "CN", "ML"];
  for (const act of acts) {
    const escaped = act.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`\\b${escaped}\\b`, "i");
    if (regex.test(q)) {
      foundAct = act.toUpperCase();
      break;
    }
  }

  if (foundAct) {
    candidates.push(`${foundAct} hours this week`);
    candidates.push(`${foundAct} hours this month`);
    candidates.push(`Total ${foundAct} study time`);
    return candidates.slice(0, 3);
  }

  if (q.includes("hour") || q.includes("time") || q.includes("study") || q.includes("session")) {
    candidates.push("How many hours did I study this week?");
    candidates.push("What did I study today?");
    candidates.push("What is my focus efficiency ratio?");
    return candidates.slice(0, 3);
  }

  if (q.includes("goal") || q.includes("target") || q.includes("pace") || q.includes("track")) {
    candidates.push("What is my goal pacing / will I finish on time?");
    candidates.push("What is my weekly goal progress?");
    return candidates.slice(0, 3);
  }

  if (q.includes("task") || q.includes("todo") || q.includes("work") || q.includes("assignment")) {
    candidates.push("What pending tasks do I have left?");
    candidates.push("What tasks are overdue?");
    return candidates.slice(0, 3);
  }

  if (q.includes("streak") || q.includes("day") || q.includes("week") || q.includes("best") || q.includes("recap")) {
    candidates.push("What is my current study streak?");
    candidates.push("What is my most productive day of the week?");
    candidates.push("Give me a weekly recap summary");
    return candidates.slice(0, 3);
  }

  return [];
}

/**
 * Pure client-side intent classifier and entity extractor.
 * Deterministic — no LLM guessing or hallucinations for mathematical queries.
 */
export function classifyHiveIntent(query: string, knownActivities?: string[]): HiveRouterMatch {
  const q = query.trim().toLowerCase();
  if (!q) {
    return { intent: "unsupported_request", confidence: 0, entities: {} };
  }

  // 1. Timeframe extraction
  let timeframe: HiveExtractedEntities["timeframe"] = undefined;
  if (
    q.includes("today") ||
    q.includes("past 24") ||
    q.includes("past 24h") ||
    q.includes("past 24 hours") ||
    q.includes("daily")
  ) {
    timeframe = "today";
  } else if (
    q.includes("this week") ||
    q.includes("past week") ||
    q.includes("past 7 days") ||
    q.includes("last 7 days") ||
    q.includes("last week") ||
    q.includes("weekly")
  ) {
    timeframe = "this_week";
  } else if (
    q.includes("this month") ||
    q.includes("past month") ||
    q.includes("past 30 days") ||
    q.includes("last 30 days") ||
    q.includes("monthly")
  ) {
    timeframe = "this_month";
  } else if (
    q.includes("all time") ||
    q.includes("all-time") ||
    q.includes("overall") ||
    q.includes("total") ||
    q.includes("in total") ||
    q.includes("all-time total")
  ) {
    timeframe = "all_time";
  }

  // 2. Activity / Subject extraction (dynamic + common synonyms)
  let activityName: string | undefined = undefined;
  const defaultActivities = [
    "cn",
    "computer networks",
    "dsa",
    "data structures",
    "algorithms",
    "ml",
    "machine learning",
    "dbms",
    "database",
    "os",
    "operating systems",
    "math",
    "mathematics",
    "python",
    "backend",
    "frontend",
    "system design",
    "networks",
    "web dev",
  ];

  const allActivityCandidates = Array.from(
    new Set([
      ...(knownActivities ?? []).map((a) => a.toLowerCase().trim()).filter(Boolean),
      ...defaultActivities,
    ])
  ).sort((a, b) => b.length - a.length);

  for (const act of allActivityCandidates) {
    const escaped = act.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`\\b${escaped}\\b`, "i");
    if (regex.test(q)) {
      activityName = act.toUpperCase();
      break;
    }
  }

  // 3. Recommendations Intent Match (Specific synthesis intent first)
  if (
    q.includes("recommend") ||
    q.includes("suggestion") ||
    q.includes("advice") ||
    q.includes("what should i study") ||
    q.includes("what should i focus on") ||
    q.includes("what should i work on") ||
    q.includes("next step") ||
    q.includes("tips")
  ) {
    return { intent: "recommendations", confidence: 0.95, entities: { activityName } };
  }

  // 4. Day of Week Pattern Intent Match
  if (
    q.includes("day of week") ||
    q.includes("day pattern") ||
    q.includes("most productive day") ||
    q.includes("best day") ||
    q.includes("worst day") ||
    q.includes("least productive day") ||
    q.includes("which day")
  ) {
    return { intent: "day_pattern", confidence: 0.95, entities: {} };
  }

  // 5. Activity Decline Intent Match
  if (
    q.includes("decline") ||
    q.includes("declining") ||
    q.includes("drop") ||
    q.includes("dropped") ||
    q.includes("falling behind") ||
    q.includes("neglecting") ||
    q.includes("less time on")
  ) {
    return { intent: "activity_decline", confidence: 0.95, entities: { activityName } };
  }

  // 6. Goal Pacing Intent Match (Specific pacing queries before general goal_progress)
  if (
    q.includes("pacing") ||
    q.includes("burn rate") ||
    q.includes("projected") ||
    q.includes("will i finish") ||
    q.includes("will i hit") ||
    q.includes("goal pace") ||
    (q.includes("pace") && (q.includes("goal") || q.includes("target") || q.includes("hour")))
  ) {
    return { intent: "goal_pacing", confidence: 0.95, entities: { activityName, timeframe } };
  }

  // 7. Recap Intent Match
  if (
    q.includes("recap") ||
    q.includes("summary for") ||
    q.includes("daily summary") ||
    q.includes("weekly summary") ||
    q.includes("monthly summary") ||
    q.includes("how was my week") ||
    q.includes("how was my day")
  ) {
    const recapRange = timeframe === "today" ? "day" : timeframe === "this_month" ? "month" : "week";
    return {
      intent: "recap",
      confidence: 0.95,
      entities: { timeframe: recapRange, activityName },
    };
  }

  // 8. Week-over-Week / Consistency Intent Match
  if (
    q.includes("consistency") ||
    q.includes("consistent") ||
    q.includes("what changed vs last week") ||
    q.includes("compared to last week") ||
    q.includes("vs last week") ||
    q.includes("vs prior week") ||
    q.includes("trend")
  ) {
    return {
      intent: "consistency",
      confidence: 0.95,
      entities: { timeframe: "this_week" },
    };
  }

  // 9. Subject Extremes (Least / Most focused)
  if (
    q.includes("least focused") ||
    q.includes("least studied") ||
    q.includes("most focused") ||
    q.includes("most studied") ||
    q.includes("which subject needs") ||
    q.includes("neglected subject") ||
    q.includes("top subject")
  ) {
    return {
      intent: "subject_extremes",
      confidence: 0.95,
      entities: { activityName },
    };
  }

  // 10. Goal Progress Intent Match
  if (
    q.includes("goal") ||
    q.includes("target") ||
    q.includes("on track") ||
    q.includes("behind pace")
  ) {
    return {
      intent: "goal_progress",
      confidence: 0.9,
      entities: { activityName, timeframe },
    };
  }

  // 11. Pending Tasks Intent Match
  if (
    q.includes("task") ||
    q.includes("todo") ||
    q.includes("pending") ||
    q.includes("overdue") ||
    q.includes("what do i have left") ||
    q.includes("to-do")
  ) {
    return {
      intent: "pending_tasks",
      confidence: 0.9,
      entities: { activityName },
    };
  }

  // 12. Streak Intent Match
  if (
    q.includes("streak") ||
    q.includes("days in a row") ||
    q.includes("consecutive") ||
    q.includes("how many days have i studied")
  ) {
    return { intent: "streak", confidence: 0.95, entities: {} };
  }

  // 13. Focus Ratio Intent Match
  if (
    q.includes("focus ratio") ||
    q.includes("efficiency") ||
    q.includes("how efficient") ||
    q.includes("focus vs break") ||
    q.includes("break ratio") ||
    (q.includes("productive") && q.includes("percent"))
  ) {
    return { intent: "focus_ratio", confidence: 0.9, entities: {} };
  }

  // 14. Today Session List Intent Match — before activity_hours catchall
  if (
    q.includes("what did i study today") ||
    q.includes("today's sessions") ||
    q.includes("sessions today") ||
    (q.includes("today") && (q.includes("studied") || q.includes("session")))
  ) {
    return { intent: "today_session_list", confidence: 0.9, entities: {} };
  }

  // 15. Calendar Events Intent Match
  if (
    q.includes("exam") ||
    q.includes("deadline") ||
    q.includes("upcoming event") ||
    q.includes("schedule") ||
    q.includes("calendar") ||
    (q.includes("what do i have") && !q.includes("task")) ||
    q.includes("what's coming up")
  ) {
    const calTf = timeframe === "today" ? "today" : timeframe === "this_month" ? "this_month" : "this_week";
    return { intent: "calendar_events", confidence: 0.9, entities: { timeframe: calTf } };
  }

  // 16. Activity Hours Query (Specific subject or overall duration) — broad catchall last
  if (
    q.includes("hour") ||
    q.includes("time spent") ||
    q.includes("how much did i study") ||
    q.includes("focus time") ||
    q.includes("duration") ||
    activityName !== undefined
  ) {
    const actTimeframe = timeframe === "today" || timeframe === "this_week" ? "this_week" : timeframe === "this_month" ? "this_month" : "all_time";
    return {
      intent: "activity_hours",
      confidence: 0.85,
      entities: { activityName, timeframe: actTimeframe },
    };
  }

  // Unmatched / Ambiguous
  return {
    intent: "unsupported_request",
    confidence: 0,
    entities: {},
  };
}

/**
 * Deterministic router: executes pure functions from analytics-engine.
 * Zero hallucination, zero LLM token cost for analytical questions.
 */
export function routeAndExecuteHiveQuery(
  query: string,
  ctx: HiveRouterContext
): HiveRouteExecutionResult {
  const sessionActivities = (ctx.sessions || []).map((s) => s.study_activities?.name || s.subject).filter(Boolean);
  const goalActivities = (ctx.goals || []).map((g) => g.activity_name || g.name).filter(Boolean);
  const knownActivities = Array.from(new Set([...sessionActivities, ...goalActivities]));

  const match = classifyHiveIntent(query, knownActivities);
  const now = ctx.nowMs ?? Date.now();

  switch (match.intent) {
    case "activity_hours": {
      const tf =
        match.entities.timeframe === "today"
          ? "today"
          : match.entities.timeframe === "this_month"
          ? "this_month"
          : match.entities.timeframe === "this_week"
          ? "this_week"
          : "all_time";
      const res = queryActivityHours(
        ctx.userId,
        ctx.sessions,
        tf,
        now,
        match.entities.activityName
      );
      return {
        intent: "activity_hours",
        handled: true,
        entities: match.entities,
        result: res,
      };
    }

    case "subject_extremes": {
      const res = querySubjectFocusExtremes(ctx.userId, ctx.sessions, now);
      return {
        intent: "subject_extremes",
        handled: true,
        entities: match.entities,
        result: res,
      };
    }

    case "consistency": {
      const res = queryWeekOverWeekConsistency(ctx.userId, ctx.sessions, now);
      return {
        intent: "consistency",
        handled: true,
        entities: match.entities,
        result: res,
      };
    }

    case "goal_progress": {
      const res = queryGoalProgress(ctx.userId, ctx.goals || [], ctx.sessions, now);
      return {
        intent: "goal_progress",
        handled: true,
        entities: match.entities,
        result: res,
      };
    }

    case "pending_tasks": {
      const res = queryPendingTaskSummary(ctx.userId, ctx.todos || [], now);
      return {
        intent: "pending_tasks",
        handled: true,
        entities: match.entities,
        result: res,
      };
    }

    case "recap": {
      const range = match.entities.timeframe === "day" || match.entities.timeframe === "today" ? "day" : match.entities.timeframe === "month" || match.entities.timeframe === "this_month" ? "month" : "week";
      const res = queryRecapSummary(
        ctx.userId,
        ctx.sessions,
        ctx.todos || [],
        ctx.calendarEvents || [],
        range,
        now
      );
      return {
        intent: "recap",
        handled: true,
        entities: match.entities,
        result: res,
      };
    }

    case "streak": {
      const res = queryStreak(ctx.userId, ctx.sessions, now);
      return { intent: "streak", handled: true, entities: match.entities, result: res };
    }

    case "focus_ratio": {
      const res = queryFocusRatio(ctx.userId, ctx.sessions, now);
      return { intent: "focus_ratio", handled: true, entities: match.entities, result: res };
    }

    case "calendar_events": {
      const tf = match.entities.timeframe === "today" ? "today" : match.entities.timeframe === "this_month" ? "this_month" : "this_week";
      const res = queryCalendarEvents(ctx.calendarEvents || [], tf, now);
      return { intent: "calendar_events", handled: true, entities: match.entities, result: res };
    }

    case "today_session_list": {
      const res = queryTodaySessionList(ctx.userId, ctx.sessions, now);
      return { intent: "today_session_list", handled: true, entities: match.entities, result: res };
    }

    case "day_pattern": {
      const res = queryDayOfWeekPattern(ctx.userId, ctx.sessions, now);
      return { intent: "day_pattern", handled: true, entities: match.entities, result: res };
    }

    case "activity_decline": {
      const res = queryActivityDecline(ctx.userId, ctx.sessions, now);
      return { intent: "activity_decline", handled: true, entities: match.entities, result: res };
    }

    case "goal_pacing": {
      const res = queryAllGoalsPacing(ctx.userId, ctx.goals || [], ctx.sessions, now);
      return { intent: "goal_pacing", handled: true, entities: match.entities, result: res };
    }

    case "recommendations": {
      const pacingRes = queryAllGoalsPacing(ctx.userId, ctx.goals || [], ctx.sessions, now);
      const declineRes = queryActivityDecline(ctx.userId, ctx.sessions, now);
      const taskRes = queryTaskActivityBreakdown(ctx.userId, ctx.todos || [], now);
      const extremesRes = querySubjectFocusExtremes(ctx.userId, ctx.sessions, now);
      const calRes = queryCalendarEvents(ctx.calendarEvents || [], "this_week", now);

      const recResult = generateRecommendations({
        goalPacing: pacingRes.value,
        activityDecline: declineRes.value,
        taskBreakdown: taskRes.value,
        subjectExtremes: extremesRes.value,
        calendarEvents: { events: calRes.value.events },
        nowMs: now,
      });

      return {
        intent: "recommendations",
        handled: true,
        entities: match.entities,
        result: recResult,
      };
    }

    case "unsupported_request":
    default: {
      const candidates = generatePartialMatchCandidates(query, knownActivities);
      return {
        intent: "unsupported_request",
        handled: false,
        entities: match.entities,
        candidates,
        message: "This question cannot be mapped to a deterministic Hive Intelligence analytics query.",
      };
    }
  }
}

