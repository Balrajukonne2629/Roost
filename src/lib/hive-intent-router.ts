import {
  queryActivityHours,
  querySubjectFocusExtremes,
  queryWeekOverWeekConsistency,
  queryGoalProgress,
  queryPendingTaskSummary,
  queryRecapSummary,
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
  message?: string;
}

/**
 * Pure client-side intent classifier and entity extractor.
 * Deterministic — no LLM guessing or hallucinations for mathematical queries.
 */
export function classifyHiveIntent(query: string): HiveRouterMatch {
  const q = query.trim().toLowerCase();
  if (!q) {
    return { intent: "unsupported_request", confidence: 0, entities: {} };
  }

  // 1. Timeframe extraction
  let timeframe: HiveExtractedEntities["timeframe"] = undefined;
  if (q.includes("today") || q.includes("past 24") || q.includes("daily")) {
    timeframe = "today";
  } else if (q.includes("this week") || q.includes("past week") || q.includes("past 7 days") || q.includes("weekly")) {
    timeframe = "this_week";
  } else if (q.includes("this month") || q.includes("past month") || q.includes("past 30 days") || q.includes("monthly")) {
    timeframe = "this_month";
  } else if (q.includes("all time") || q.includes("all-time") || q.includes("overall") || q.includes("total")) {
    timeframe = "all_time";
  }

  // 2. Activity / Subject extraction
  let activityName: string | undefined = undefined;
  const commonActivities = [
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

  for (const act of commonActivities) {
    // Word boundary search
    const regex = new RegExp(`\\b${act}\\b`, "i");
    if (regex.test(q)) {
      activityName = act.toUpperCase();
      break;
    }
  }

  // 3. Recap Intent Match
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

  // 4. Week-over-Week / Consistency Intent Match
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

  // 5. Subject Extremes (Least / Most focused)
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

  // 6. Goal Progress Intent Match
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

  // 7. Pending Tasks Intent Match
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

  // 8. Activity Hours Query (Specific subject or overall duration)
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
  const match = classifyHiveIntent(query);
  const now = ctx.nowMs ?? Date.now();

  switch (match.intent) {
    case "activity_hours": {
      const tf = match.entities.timeframe === "this_month" ? "this_month" : match.entities.timeframe === "this_week" ? "this_week" : "all_time";
      const res = queryActivityHours(ctx.userId, ctx.sessions, tf, now);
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

    case "unsupported_request":
    default:
      return {
        intent: "unsupported_request",
        handled: false,
        entities: match.entities,
        message: "This question cannot be mapped to a deterministic Hive Intelligence analytics query. Please rephrase or specify a subject/timeframe.",
      };
  }
}
