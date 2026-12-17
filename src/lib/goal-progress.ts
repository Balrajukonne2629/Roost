import { formatDateKeyInTimezone } from "./date-key";

export interface GoalLike {
  kind: "weekly_hours" | "monthly_hours" | "activity_hours";
  activity_id: string | null;
  target_hours: number;
  starts_on: string;
  ends_on: string;
}

export interface SessionLike {
  started_at: string;
  focus_seconds: number;
  activity_id: string | null;
}

export function computeGoalProgressHours(
  goal: GoalLike,
  sessions: SessionLike[],
  timeZone: string
): { loggedHours: number; targetHours: number; percent: number } {
  let totalSec = 0;
  for (const s of sessions) {
    if (goal.kind === "activity_hours" && goal.activity_id && s.activity_id !== goal.activity_id) {
      continue;
    }
    const dayKey = formatDateKeyInTimezone(new Date(s.started_at), timeZone);
    if (dayKey >= goal.starts_on && dayKey <= goal.ends_on) {
      totalSec += s.focus_seconds;
    }
  }
  const loggedHours = Number((totalSec / 3600).toFixed(2));
  const percent = goal.target_hours > 0 ? Math.min(100, Math.round((loggedHours / goal.target_hours) * 100)) : 0;
  return { loggedHours, targetHours: goal.target_hours, percent };
}
