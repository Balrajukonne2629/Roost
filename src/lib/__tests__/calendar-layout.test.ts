import { describe, expect, it } from "vitest";
import {
  buildMonthGrid,
  getDaySegments,
  getZonedParts,
  layoutOverlappingSegments,
} from "../calendar-layout";
import { planCalendarReminders } from "../calendar-reminders";
import { expandRecurringEvents } from "../recurrence";

describe("calendar layout, DST, midnight, and reminders", () => {
  it("expands daily recurrence across month boundary in explicit timezone", () => {
    const ev = {
      id: "e1",
      starts_at: "2026-01-30T14:00:00.000Z",
      ends_at: "2026-01-30T15:00:00.000Z",
      recurrence_rule: "daily" as const,
      recurrence_interval: 1,
    };
    const occs = expandRecurringEvents(
      [ev],
      new Date("2026-01-30T00:00:00.000Z"),
      new Date("2026-02-02T23:59:59.000Z"),
      "America/New_York"
    );
    expect(occs.map((o) => o.occurrence_date)).toEqual([
      "2026-01-30",
      "2026-01-31",
      "2026-02-01",
      "2026-02-02",
    ]);
  });

  it("handles DST spring-forward day (2026-03-08 America/New_York) cleanly", () => {
    // 2026-03-08 02:00 EST -> 03:00 EDT; 14:00Z is 09:00 EST before DST, 10:00 EDT after
    const beforeDst = getZonedParts(new Date("2026-03-07T14:00:00.000Z"), "America/New_York");
    const onDst = getZonedParts(new Date("2026-03-08T14:00:00.000Z"), "America/New_York");
    expect(beforeDst.dateKey).toBe("2026-03-07");
    expect(beforeDst.hour).toBe(9);
    expect(onDst.dateKey).toBe("2026-03-08");
    expect(onDst.hour).toBe(10);
  });

  it("splits a midnight-crossing event into two day segments", () => {
    const occs = expandRecurringEvents(
      [
        {
          id: "night",
          starts_at: "2026-05-01T23:00:00.000Z",
          ends_at: "2026-05-02T01:30:00.000Z",
        },
      ],
      new Date("2026-05-01T00:00:00.000Z"),
      new Date("2026-05-02T23:59:59.000Z"),
      "UTC"
    );
    const day1 = getDaySegments(occs, "2026-05-01", "UTC");
    const day2 = getDaySegments(occs, "2026-05-02", "UTC");
    expect(day1).toHaveLength(1);
    expect(day1[0].startMin).toBe(23 * 60);
    expect(day1[0].endMin).toBe(24 * 60);
    expect(day2).toHaveLength(1);
    expect(day2[0].startMin).toBe(0);
    expect(day2[0].endMin).toBe(90);
  });

  it("places overlapping events side-by-side in separate columns", () => {
    const base = {
      parent_event_id: "x",
      is_occurrence: false,
      occurrence_date: "2026-05-01",
      starts_at: "2026-05-01T10:00:00.000Z",
      ends_at: "2026-05-01T11:00:00.000Z",
    };
    const placed = layoutOverlappingSegments([
      { occurrence: { ...base, id: "a", event: { id: "a", starts_at: base.starts_at, ends_at: base.ends_at } }, startMin: 600, endMin: 660 },
      { occurrence: { ...base, id: "b", event: { id: "b", starts_at: base.starts_at, ends_at: base.ends_at } }, startMin: 615, endMin: 690 },
      { occurrence: { ...base, id: "c", event: { id: "c", starts_at: base.starts_at, ends_at: base.ends_at } }, startMin: 720, endMin: 780 },
    ]);
    expect(placed[0]).toMatchObject({ col: 0, totalCols: 2 });
    expect(placed[1]).toMatchObject({ col: 1, totalCols: 2 });
    expect(placed[2]).toMatchObject({ col: 0, totalCols: 1 });
  });

  it("buildMonthGrid returns 42 cells covering the anchor month", () => {
    const grid = buildMonthGrid(new Date("2026-05-15T12:00:00.000Z"), "UTC");
    expect(grid).toHaveLength(42);
    expect(grid.filter((c) => c.inMonth)).toHaveLength(31);
  });

  it("planCalendarReminders schedules next 7 days with 10m default and respects prefs", () => {
    const now = Date.parse("2026-05-01T10:00:00.000Z");
    const occs = [
      {
        id: "in-win",
        parent_event_id: "in-win",
        is_occurrence: false,
        occurrence_date: "2026-05-02",
        starts_at: "2026-05-02T10:00:00.000Z",
        ends_at: null,
        event: { id: "in-win", title: "Study", starts_at: "2026-05-02T10:00:00.000Z", ends_at: null, reminder_minutes: null },
      },
      {
        id: "too-late",
        parent_event_id: "too-late",
        is_occurrence: false,
        occurrence_date: "2026-05-10",
        starts_at: "2026-05-10T10:00:00.000Z",
        ends_at: null,
        event: { id: "too-late", title: "Far", starts_at: "2026-05-10T10:00:00.000Z", ends_at: null, reminder_minutes: 10 },
      },
    ];

    const planned = planCalendarReminders(occs, [{ type: "calendar_reminder", enabled: true }], now);
    expect(planned).toHaveLength(1);
    expect(planned[0].fireAtMs).toBe(Date.parse("2026-05-02T09:50:00.000Z"));
    expect(planned[0].body).toBe("Study in 10m");

    const disabled = planCalendarReminders(occs, [{ type: "calendar_reminder", enabled: false }], now);
    expect(disabled).toEqual([]);
  });
});
