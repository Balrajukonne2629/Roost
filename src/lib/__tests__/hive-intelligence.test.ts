import { describe, expect, it } from "vitest";
import { answerHiveQuery } from "../hive-intelligence";

const ctx = {
  personalTodayMin: 45,
  personalWeekMin: 300,
  teamTodayMin: 180,
  teamWeekMin: 900,
  teamStreak: 5,
  topMemberName: "Alice",
  topMemberMin: 420,
  upcomingEventsCount: 2,
  openTasksCount: 4,
};

describe("hive-intelligence (R-HIVE-01..06)", () => {
  it("distinguishes today from this week (B-027)", () => {
    expect(answerHiveQuery("How much did I study today?", ctx)).toContain("45m");
    expect(answerHiveQuery("How much did I study this week?", ctx)).toContain("5.0h");
  });

  it("answers team intents and unknown fallback", () => {
    expect(answerHiveQuery("Team total today", ctx)).toContain("3.0h");
    expect(answerHiveQuery("Who studied most this week?", ctx)).toContain("Alice");
    expect(answerHiveQuery("What is our team streak?", ctx)).toContain("5 day(s)");
    expect(answerHiveQuery("Who won the world cup?", ctx)).toContain("didn't recognize");
  });
});
