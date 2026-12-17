import { describe, expect, it } from "vitest";
import {
  defaultCalendarWindow,
  flattenChronologicalPages,
  flattenPages,
  getNextCursor,
} from "../pagination";

describe("pagination cursor helpers", () => {
  it("getNextCursor returns undefined when page is shorter than pageSize", () => {
    const page = [{ id: "1", created_at: "2026-01-02T00:00:00Z" }];
    expect(getNextCursor(page, 30, (r) => r.created_at)).toBeUndefined();
    expect(getNextCursor<{ created_at: string }>([], 30, (r) => r.created_at)).toBeUndefined();
  });

  it("getNextCursor returns last item key when page is full", () => {
    const page = [
      { id: "1", started_at: "2026-01-03T00:00:00Z" },
      { id: "2", started_at: "2026-01-02T00:00:00Z" },
    ];
    expect(getNextCursor(page, 2, (r) => r.started_at)).toBe("2026-01-02T00:00:00Z");
  });

  it("flattenPages preserves order and deduplicates boundary rows by id", () => {
    const pages = [
      [
        { id: "a", v: 1 },
        { id: "b", v: 2 },
      ],
      [
        { id: "b", v: 2 },
        { id: "c", v: 3 },
      ],
    ];
    expect(flattenPages(pages)).toEqual([
      { id: "a", v: 1 },
      { id: "b", v: 2 },
      { id: "c", v: 3 },
    ]);
  });

  it("flattenChronologicalPages orders oldest-to-newest and deduplicates", () => {
    // Page 0 = newest [m4, m3], Page 1 = older [m2, m1] (with m3 boundary overlap)
    const pages = [
      [{ id: "m4" }, { id: "m3" }],
      [{ id: "m3" }, { id: "m2" }, { id: "m1" }],
    ];
    expect(flattenChronologicalPages(pages).map((m) => m.id)).toEqual(["m1", "m2", "m3", "m4"]);
  });

  it("defaultCalendarWindow spans -7d to +30d", () => {
    const now = new Date("2026-05-10T12:00:00.000Z");
    const { start, end } = defaultCalendarWindow(now);
    expect(start.toISOString()).toBe("2026-05-03T12:00:00.000Z");
    expect(end.toISOString()).toBe("2026-06-09T12:00:00.000Z");
  });
});
