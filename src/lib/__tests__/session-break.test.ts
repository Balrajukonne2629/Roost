import { describe, expect, it } from "vitest";
import {
  applyTimerEvent,
  computeTimerSnapshot,
  createStartEvent,
  replayTimerEvents,
  type TimerEvent,
  type TimerEventType,
} from "../timer-machine";

const base = 1_700_000_000_000;
const start = createStartEvent({
  userId: "student",
  subject: "Calculus",
  activityId: null,
  nowMs: base,
});
const at = (seconds: number) => base + seconds * 1000;
function event(eventType: TimerEventType, seconds: number, seq: number): TimerEvent {
  return { ...start, eventType, occurredAtMs: at(seconds), seq };
}

describe("session breaks", () => {
  const running = replayTimerEvents([start]);
  const resting = applyTimerEvent(running, event("break", 60, 1));
  const resumed = applyTimerEvent(resting, event("resume", 90, 2));

  it("start -> break", () => {
    expect(resting).toMatchObject({ status: "break", activeBreakStartMs: at(60), breakCount: 1 });
  });

  it("break -> resume", () => {
    expect(resumed).toMatchObject({ status: "running", activeBreakStartMs: 0, accumulatedBreakSec: 30 });
  });

  it("resume -> break", () => {
    expect(applyTimerEvent(resumed, event("break", 120, 3))).toMatchObject({
      status: "break", activeBreakStartMs: at(120), breakCount: 2,
    });
  });

  it("stop closes an open break at the stop timestamp", () => {
    const stop = event("stop", 105, 2);
    // The hook takes its final snapshot before reducing stop to idle.
    expect(computeTimerSnapshot(resting, stop.occurredAtMs)).toMatchObject({
      focusSeconds: 60, breakSeconds: 45,
    });
    expect(applyTimerEvent(resting, stop)).toMatchObject({ status: "idle", activeBreakStartMs: 0 });
  });

  it("rejects start during a break", () => {
    expect(() => applyTimerEvent(resting, event("start", 70, 2))).toThrow(/start from break/);
  });

  it("rejects resume without a break", () => {
    expect(() => applyTimerEvent(running, event("resume", 30, 1))).toThrow(/resume from running/);
  });

  it("rejects a second consecutive break", () => {
    expect(() => applyTimerEvent(resting, event("break", 75, 2))).toThrow(/break from break/);
  });

  it("excludes active and completed breaks from focus", () => {
    expect(computeTimerSnapshot(resting, at(85)).focusSeconds).toBe(60);
    expect(computeTimerSnapshot(resumed, at(115)).focusSeconds).toBe(85);
  });

  it("accumulates multiple breaks across replay", () => {
    const events = [start, event("break", 60, 1), event("resume", 90, 2), event("break", 120, 3)];
    expect(computeTimerSnapshot(replayTimerEvents(events), at(140)).breakSeconds).toBe(50);
    const finished = replayTimerEvents([...events, event("resume", 140, 4)]);
    expect(computeTimerSnapshot(finished, at(160)).breakSeconds).toBe(50);
  });
});
