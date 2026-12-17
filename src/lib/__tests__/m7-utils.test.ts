import { describe, expect, it } from "vitest";
import { buildSessionsCsv } from "../csv-export";
import { isNewerVersion } from "../updates";

describe("M7 csv-export & updates", () => {
  it("escapes commas, quotes, and newlines in CSV export (O-6)", () => {
    const csv = buildSessionsCsv([
      {
        subject: 'DBMS, "3NF"',
        started_at: "2026-12-07T08:00:00Z",
        ended_at: "2026-12-07T09:00:00Z",
        focus_seconds: 3600,
        break_seconds: 0,
        break_count: 0,
        notes: "line1\nline2",
      },
    ]);
    expect(csv).toContain('"DBMS, ""3NF"""');
    expect(csv).toContain('"line1\nline2"');
  });

  it("compares semver versions accurately (R-SET-02)", () => {
    expect(isNewerVersion("v1.0.1", "1.0.0")).toBe(true);
    expect(isNewerVersion("1.1.0", "1.0.9")).toBe(true);
    expect(isNewerVersion("1.0.0", "1.0.0")).toBe(false);
    expect(isNewerVersion("0.9.9", "1.0.0")).toBe(false);
  });
});
