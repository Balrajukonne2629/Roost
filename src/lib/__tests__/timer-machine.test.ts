import { describe, expect, it } from "vitest";
import { MAX_FOCUS_SECONDS } from "../session-lifecycle";
import {
  INITIAL_TIMER_STATE,
  applyTimerEvent,
  canTransition,
  computeTimerSnapshot,
  createStartEvent,
  replayTimerEvents,
} from "../timer-machine";

describe("timer-machine (T-202)", () => {
  it("enforces valid and invalid transitions across idle, running, and break", () => {
    expect(canTransition("idle", "start")).toBe(true);
    expect(canTransition("idle", "break")).toBe(false);
    expect(canTransition("idle", "resume")).toBe(false);
    expect(canTransition("idle", "stop")).toBe(false);

    expect(canTransition("running", "start")).toBe(false);
    expect(canTransition("running", "break")).toBe(true);
    expect(canTransition("running", "resume")).toBe(false);
    expect(canTransition("running", "stop")).toBe(true);

    expect(canTransition("break", "start")).toBe(false);
    expect(canTransition("break", "break")).toBe(false);
    expect(canTransition("break", "resume")).toBe(true);
    expect(canTransition("break", "stop")).toBe(true);
  });

  it("replays kill-and-reopen events with accurate focus and break seconds", () => {
    const startMs = 1_700_000_000_000;
    const startEv = createStartEvent({
      userId: "user-1",
      subject: "DBMS",
      activityId: "act-1",
      nowMs: startMs,
    });
    const events = [
      startEv,
      { ...startEv, eventType: "break" as const, occurredAtMs: startMs + 600_000, seq: 1 },
      { ...startEv, eventType: "resume" as const, occurredAtMs: startMs + 780_000, seq: 2 },
    ];
    const state = replayTimerEvents(events);
    expect(state.status).toBe("running");
    expect(state.breakCount).toBe(1);
    expect(state.accumulatedBreakSec).toBe(180);

    // 10 minutes later in background
    const snap = computeTimerSnapshot(state, startMs + 1_380_000);
    expect(snap.focusSeconds).toBe(1200);
    expect(snap.breakSeconds).toBe(180);
    expect(snap.reachedCap).toBe(false);
  });

  it("rejects double stop and out-of-order sequences", () => {
    const startMs = 1_700_000_000_000;
    const startEv = createStartEvent({
      userId: "user-1",
      subject: "OS",
      activityId: null,
      nowMs: startMs,
    });
    const running = applyTimerEvent(INITIAL_TIMER_STATE, startEv);
    const stopped = applyTimerEvent(running, {
      ...startEv,
      eventType: "stop",
      occurredAtMs: startMs + 60_000,
      seq: 1,
    });
    expect(stopped.status).toBe("idle");

    expect(() =>
      applyTimerEvent(stopped, {
        ...startEv,
        eventType: "stop",
        occurredAtMs: startMs + 61_000,
        seq: 2,
      })
    ).toThrow(/Invalid timer transition/);

    expect(() =>
      applyTimerEvent(running, {
        ...startEv,
        eventType: "break",
        occurredAtMs: startMs + 10_000,
        seq: 99,
      })
    ).toThrow(/Out-of-order/);
  });

  it("caps focus time at 6 hours", () => {
    const startMs = 1_700_000_000_000;
    const startEv = createStartEvent({
      userId: "user-1",
      subject: "Algorithms",
      activityId: null,
      nowMs: startMs,
    });
    const running = applyTimerEvent(INITIAL_TIMER_STATE, startEv);
    const snap = computeTimerSnapshot(running, startMs + 8 * 3600 * 1000);
    expect(snap.focusSeconds).toBe(MAX_FOCUS_SECONDS);
    expect(snap.reachedCap).toBe(true);
  });
});
