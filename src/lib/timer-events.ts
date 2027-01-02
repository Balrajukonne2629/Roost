import {
  breakDeadline,
  canTransition,
  computeTimerSnapshot,
  replayTimerEvents,
  type TimerEvent,
  type TimerState,
} from "./timer-machine";

let tail = Promise.resolve();
export async function serializeTimer<T>(key: string, work: () => Promise<T>): Promise<T> {
  // Web Locks coordinate tabs. Older webviews still serialize local actions.
  if (globalThis.navigator?.locks) return await navigator.locks.request(key, work);
  const result = tail.then(work);
  tail = result.then(
    () => undefined,
    () => undefined
  );
  return result;
}

export interface EventStore {
  load: () => Promise<TimerEvent[]>;
  append: (event: TimerEvent) => Promise<void>;
}

type Action = "break" | "resume" | "stop" | "expire" | TimerEvent;

export function summaryAt(state: TimerState, end: number) {
  const snap = computeTimerSnapshot(state, end);
  return {
    subject: state.subject,
    focusSeconds: Math.max(1, snap.focusSeconds),
    breakSeconds: snap.breakSeconds,
    breakCount: state.breakCount,
  };
}

// Recompute both the transition and sequence under the lock, including on retry.
export async function writeTimerEvent(
  store: EventStore,
  action: Action,
  sessionId: string | null,
  now = Date.now
) {
  for (let attempt = 0; ; attempt++) {
    const events = await store.load();
    const state = replayTimerEvents(events);
    const time = now();
    let event: TimerEvent;
    if (typeof action !== "string") {
      if (state.status !== "idle") throw new Error("Session already active");
      event = action;
    } else {
      if (!sessionId || state.sessionId !== sessionId) return;
      const deadline = breakDeadline(state);
      const type = time >= deadline ? "stop" : action;
      if (type === "expire" || !canTransition(state.status, type)) return;
      event = {
        sessionId,
        eventType: type,
        seq: state.nextSeq,
        subject: state.subject,
        activityId: state.activityId,
        occurredAtMs: Math.min(time, deadline),
      };
    }
    try {
      await store.append(event);
      return { state, event, events: [...events, event] };
    } catch (err) {
      if (attempt || (err as { code?: string }).code !== "23505") throw err;
    }
  }
}
