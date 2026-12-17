import { describe, expect, it } from "vitest";
import { computeWellbeingStats } from "../wellbeing";

describe("wellbeing (R-WELL-01..03)", () => {
  it("computes today, week, month, last7Days in user's saved timezone", () => {
    const now = new Date("2026-12-07T10:00:00.000Z"); // 15:30 in Asia/Kolkata
    const sessions = [
      // 2026-12-06 20:00 UTC -> 2026-12-07 01:30 Asia/Kolkata (today!)
      { started_at: "2026-12-06T20:00:00.000Z", focus_seconds: 1800, break_seconds: 200 },
      // 2026-12-05 10:00 UTC -> 2026-12-05 (last 7 days & month, not today or this week Mon+)
      { started_at: "2026-12-05T10:00:00.000Z", focus_seconds: 3600, break_seconds: 0 },
    ];
    const stats = computeWellbeingStats(sessions, now, "Asia/Kolkata");
    expect(stats.today.focusSeconds).toBe(1800);
    expect(stats.today.sessionCount).toBe(1);
    expect(stats.today.focusRatio).toBe(90);
    expect(stats.last7Days.focusSeconds).toBe(5400);
    expect(stats.thisMonth.sessionCount).toBe(2);
  });
});
