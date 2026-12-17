import { describe, expect, it } from "vitest";
import {
  MAX_FOCUS_SECONDS,
  calcFocusSeconds,
  generateDeterministicSessionId,
  isSessionExpired,
  validateManualSessionInput,
} from "../session-lifecycle";

describe("session-lifecycle", () => {
  it("generates deterministic UUIDv5-shaped IDs from userId and start", () => {
    const a = generateDeterministicSessionId("user-1", "2026-12-07T08:00:00.000Z");
    const b = generateDeterministicSessionId("user-1", 1796630400000);
    const c = generateDeterministicSessionId("user-2", "2026-12-07T08:00:00.000Z");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("calculates focus seconds excluding accumulated and active breaks, capped at 6h", () => {
    const start = 1_700_000_000_000;
    const now = start + 3_600_000; // +1h
    expect(calcFocusSeconds(start, now, 300, 0)).toBe(3300);
    expect(calcFocusSeconds(start, now, 300, now - 120_000)).toBe(3180);
    expect(calcFocusSeconds(start, start + 30_000_000, 0, 0)).toBe(MAX_FOCUS_SECONDS);
    expect(isSessionExpired(start, start + 21_600_000, 0, 0)).toBe(true);
  });

  it("validates manual sessions against explicit nowMs", () => {
    const now = new Date("2026-12-07T12:00:00.000Z").getTime();
    expect(
      validateManualSessionInput(
        {
          subject: "DBMS",
          started_at: "2026-12-07T10:00:00.000Z",
          ended_at: "2026-12-07T11:30:00.000Z",
          break_seconds: 600,
        },
        now
      )
    ).toEqual({ valid: true, focus_seconds: 4800, break_seconds: 600 });

    const future = validateManualSessionInput(
      {
        subject: "DBMS",
        started_at: "2026-12-07T11:00:00.000Z",
        ended_at: "2026-12-07T12:05:00.000Z",
      },
      now
    );
    expect(future.valid).toBe(false);

    const overCap = validateManualSessionInput(
      {
        subject: "DBMS",
        started_at: "2026-12-07T04:00:00.000Z",
        ended_at: "2026-12-07T11:00:00.000Z",
      },
      now
    );
    expect(overCap.valid).toBe(false);
  });
});
