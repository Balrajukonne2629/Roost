import { serializeTimer, summaryAt, writeTimerEvent } from "../timer-events";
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
      status: "break",
      activeBreakStartMs: at(120),
      breakCount: 2,
    });
  });

  it("stop closes an open break at the stop timestamp", () => {
    const stop = event("stop", 105, 2);
    // The hook takes its final snapshot before reducing stop to idle.
    expect(computeTimerSnapshot(resting, stop.occurredAtMs)).toMatchObject({
      focusSeconds: 60,
      breakSeconds: 45,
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

function fixture() {
  const rows = [start, event("break", 60, 1)];
  const store = {
    load: async () => [...rows],
    append: async (ev: TimerEvent) => {
      if (rows.some((r) => r.seq === ev.seq)) throw { code: "23505" };
      rows.push(ev);
    },
  };
  return { rows, store };
}

describe("break deadline and event ownership", () => {
  it("keeps a 1:59:59 break open", async () => {
    const { store, rows } = fixture();
    await writeTimerEvent(store, "expire", start.sessionId, () => at(60 + 7199));
    expect(replayTimerEvents(rows).status).toBe("break");
  });

  it.each([7200, 7201, 43200, 259200])(
    "ends a recovered break after %i seconds at the inclusive deadline",
    async (seconds) => {
      const { store, rows } = fixture();
      const result = await writeTimerEvent(store, "expire", start.sessionId, () => at(60 + seconds));
      expect(rows[2]).toEqual(event("stop", 7260, 2));
      expect(summaryAt(result!.state, result!.event.occurredAtMs)).toMatchObject({
        focusSeconds: 60,
        breakSeconds: 7200,
        breakCount: 1,
      });
    }
  );

  it.each(["resume", "stop"] as const)("caps late %s and preserves earlier breaks", async (action) => {
    const { store, rows } = fixture();
    rows.push(event("resume", 90, 2), event("break", 120, 3));
    const result = await writeTimerEvent(store, action, start.sessionId, () => at(9000));
    expect(result!.event).toEqual(event("stop", 7320, 4));
    expect(summaryAt(result!.state, at(7320))).toMatchObject({ focusSeconds: 90, breakSeconds: 7230 });
  });

  it("ignores a history missing its start", () => {
    expect(replayTimerEvents([event("break", 60, 1)]).status).toBe("idle");
  });

  it("serializes duplicate recovery and appends just one stop", async () => {
    const { store, rows } = fixture();
    const expire = () =>
      serializeTimer("test", () => writeTimerEvent(store, "expire", start.sessionId, () => at(9000)));
    await Promise.all([expire(), expire()]);
    expect(rows.slice(2)).toEqual([event("stop", 7260, 2)]);
  });

  it("rechecks a concurrent stop after 23505 when tabs cannot share a lock", async () => {
    const { store, rows } = fixture();
    const recover = () => writeTimerEvent(store, "expire", start.sessionId, () => at(9000));
    const results = await Promise.all([recover(), recover()]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(rows.slice(2)).toEqual([event("stop", 7260, 2)]);
  });

  it("serializes rapid clicks and drops a repeated transition", async () => {
    const { store, rows } = fixture();
    const resume = () =>
      serializeTimer("test", () => writeTimerEvent(store, "resume", start.sessionId, () => at(80)));
    await Promise.all([resume(), resume()]);
    expect(rows.slice(2)).toEqual([event("resume", 80, 2)]);
  });

  it("re-reads after 23505 and retries stop with the next sequence", async () => {
    const { store, rows } = fixture();
    const append = store.append;
    const attempts: number[] = [];
    store.append = async (ev) => {
      attempts.push(ev.seq);
      if (attempts.length === 1) rows.push(event("resume", 70, 2));
      await append(ev);
    };
    await writeTimerEvent(store, "stop", start.sessionId, () => at(90));
    expect(attempts).toEqual([2, 3]);
    expect(rows[3]).toEqual(event("stop", 90, 3));
  });

  it("surfaces a second conflict without retrying again", async () => {
    const { store } = fixture();
    let calls = 0;
    store.append = async () => {
      calls++;
      throw { code: "23505" };
    };
    await expect(writeTimerEvent(store, "stop", start.sessionId)).rejects.toMatchObject({ code: "23505" });
    expect(calls).toBe(2);
  });
});
