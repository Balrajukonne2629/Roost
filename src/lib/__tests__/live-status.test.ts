import { describe, expect, it } from "vitest";
import {
  AWAY_THRESHOLD_MS,
  OFFLINE_THRESHOLD_MS,
  resolveLiveState,
  sortLiveStatusRows,
} from "../live-status";

const BASE = Date.UTC(2026, 11, 8, 12, 0, 0);
const iso = (ms: number) => new Date(ms).toISOString();

describe("resolveLiveState", () => {
  it("maps studying, break, and idle states (reserved paused maps to studying when fresh)", () => {
    expect(resolveLiveState({ state: "studying", updated_at: iso(BASE) }, BASE + 1000)).toBe(
      "studying"
    );
    expect(resolveLiveState({ state: "break", updated_at: iso(BASE) }, BASE + 1000)).toBe("break");
    expect(resolveLiveState({ state: "idle", updated_at: iso(BASE) }, BASE + 1000)).toBe("offline");
  });

  it("transitions to away at exactly 6 minutes and offline at exactly 30 minutes", () => {
    expect(
      resolveLiveState({ state: "studying", updated_at: iso(BASE) }, BASE + AWAY_THRESHOLD_MS - 1)
    ).toBe("studying");
    expect(
      resolveLiveState({ state: "studying", updated_at: iso(BASE) }, BASE + AWAY_THRESHOLD_MS)
    ).toBe("away");

    expect(
      resolveLiveState({ state: "break", updated_at: iso(BASE) }, BASE + OFFLINE_THRESHOLD_MS - 1)
    ).toBe("away");
    expect(
      resolveLiveState({ state: "break", updated_at: iso(BASE) }, BASE + OFFLINE_THRESHOLD_MS)
    ).toBe("offline");
  });

  it("handles forward clock skew without false away/offline", () => {
    expect(resolveLiveState({ state: "studying", updated_at: iso(BASE + 120_000) }, BASE)).toBe(
      "studying"
    );
    expect(resolveLiveState({ state: "break", updated_at: iso(BASE + 600_000) }, BASE)).toBe(
      "break"
    );
  });

  it("sorts studying, break, away, offline in order", () => {
    const rows = [
      { state: "idle" as const, updated_at: iso(BASE), state_since: iso(BASE) },
      { state: "studying" as const, updated_at: iso(BASE - AWAY_THRESHOLD_MS), state_since: iso(BASE) },
      { state: "break" as const, updated_at: iso(BASE), state_since: iso(BASE) },
      { state: "studying" as const, updated_at: iso(BASE), state_since: iso(BASE) },
    ];
    const resolved = sortLiveStatusRows(rows, BASE).map((r) => resolveLiveState(r, BASE));
    expect(resolved).toEqual(["studying", "break", "away", "offline"]);
  });
});
