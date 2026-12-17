import { describe, expect, it } from "vitest";
import { expandSingleEvent, getNextUpcomingOccurrence, sortWeekDays } from "../recurrence";

describe("recurrence", () => {
  it("sorts and deduplicates custom weekdays", () => {
    expect(sortWeekDays(["FR", "MO", "FR", "SU"])).toEqual(["SU", "MO", "FR"]);
  });

  it("expands weekly custom days in sorted chronological order", () => {
    const occs = expandSingleEvent(
      {
        id: "ev-1",
        starts_at: "2026-12-07T09:00:00.000Z", // Monday
        ends_at: "2026-12-07T10:00:00.000Z",
        recurrence_rule: "weekly",
        recurrence_days: ["FR", "MO"],
        recurrence_count: 4,
      },
      new Date("2026-12-07T00:00:00.000Z"),
      new Date("2026-12-20T23:59:59.000Z"),
      "UTC"
    );
    expect(occs.map((o) => o.occurrence_date)).toEqual([
      "2026-12-07",
      "2026-12-11",
      "2026-12-14",
      "2026-12-18",
    ]);
  });

  it("does not silently truncate long daily series over 500 days", () => {
    const occs = expandSingleEvent(
      {
        id: "ev-long",
        starts_at: "2025-01-01T10:00:00.000Z",
        ends_at: null,
        recurrence_rule: "daily",
      },
      new Date("2026-12-01T00:00:00.000Z"),
      new Date("2026-12-05T23:59:59.000Z"),
      "UTC"
    );
    expect(occs.map((o) => o.occurrence_date)).toEqual([
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
    ]);
  });

  it("computes occurrence_date in the user's saved timezone near midnight", () => {
    const occs = expandSingleEvent(
      {
        id: "ev-tz",
        starts_at: "2026-12-07T20:00:00.000Z", // 2026-12-08 01:30 in Asia/Kolkata
        ends_at: null,
      },
      new Date("2026-12-07T00:00:00.000Z"),
      new Date("2026-12-08T00:00:00.000Z"),
      "Asia/Kolkata"
    );
    expect(occs[0]?.occurrence_date).toBe("2026-12-08");
  });

  it("finds next upcoming occurrence with explicit fromDate", () => {
    const next = getNextUpcomingOccurrence(
      {
        id: "ev-next",
        starts_at: "2026-12-01T10:00:00.000Z",
        ends_at: null,
        recurrence_rule: "daily",
      },
      new Date("2026-12-07T08:00:00.000Z"),
      "UTC"
    );
    expect(next?.occurrence_date).toBe("2026-12-07");
  });
});
