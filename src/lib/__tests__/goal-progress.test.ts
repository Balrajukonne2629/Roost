import { describe, expect, it } from "vitest";
import { computeGoalProgressHours } from "../goal-progress";

describe("goal-progress (R-GOAL-02)", () => {
  it("computes hours within date range using user's saved timezone", () => {
    const goal = {
      kind: "weekly_hours" as const,
      activity_id: null,
      target_hours: 10,
      starts_on: "2026-12-07",
      ends_on: "2026-12-13",
    };
    const sessions = [
      // 2026-12-06 20:00 UTC is 2026-12-07 01:30 in Asia/Kolkata -> counts!
      { started_at: "2026-12-06T20:00:00.000Z", focus_seconds: 3600, activity_id: null },
      // 2026-12-06 10:00 UTC is 2026-12-06 15:30 in Asia/Kolkata -> before range
      { started_at: "2026-12-06T10:00:00.000Z", focus_seconds: 3600, activity_id: null },
    ];
    expect(computeGoalProgressHours(goal, sessions, "Asia/Kolkata")).toEqual({
      loggedHours: 1,
      targetHours: 10,
      percent: 10,
    });
  });
});
