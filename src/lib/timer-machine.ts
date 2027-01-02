import { BREAK_LIMIT_MS } from "./timer-limits.json";
import { MAX_FOCUS_SECONDS, calcFocusSeconds, generateDeterministicSessionId } from "./session-lifecycle";

export type TimerStatus = "idle" | "running" | "break";
export type TimerEventType = "start" | "break" | "resume" | "stop";

export interface TimerEvent {
  sessionId: string;
  eventType: TimerEventType;
  subject: string;
  activityId: string | null;
  occurredAtMs: number;
  seq: number;
}

export interface TimerState {
  status: TimerStatus;
  sessionId: string | null;
  subject: string;
  activityId: string | null;
  startedAtMs: number;
  accumulatedBreakSec: number;
  activeBreakStartMs: number;
  breakCount: number;
  nextSeq: number;
}

export const INITIAL_TIMER_STATE: TimerState = {
  status: "idle",
  sessionId: null,
  subject: "",
  activityId: null,
  startedAtMs: 0,
  accumulatedBreakSec: 0,
  activeBreakStartMs: 0,
  breakCount: 0,
  nextSeq: 0,
};

export function canTransition(status: TimerStatus, eventType: TimerEventType): boolean {
  if (status === "idle") return eventType === "start";
  if (status === "running") return eventType === "break" || eventType === "stop";
  return eventType === "resume" || eventType === "stop";
}

export function applyTimerEvent(state: TimerState, event: TimerEvent): TimerState {
  if (!canTransition(state.status, event.eventType)) {
    throw new Error(`Invalid timer transition: ${event.eventType} from ${state.status}`);
  }
  if (event.seq !== state.nextSeq) {
    throw new Error(`Out-of-order timer event seq ${event.seq}, expected ${state.nextSeq}`);
  }

  switch (event.eventType) {
    case "start":
      return {
        status: "running",
        sessionId: event.sessionId,
        subject: event.subject.trim(),
        activityId: event.activityId,
        startedAtMs: event.occurredAtMs,
        accumulatedBreakSec: 0,
        activeBreakStartMs: 0,
        breakCount: 0,
        nextSeq: 1,
      };
    case "break":
      return {
        ...state,
        status: "break",
        activeBreakStartMs: event.occurredAtMs,
        breakCount: state.breakCount + 1,
        nextSeq: state.nextSeq + 1,
      };
    case "resume": {
      const breakSec = Math.max(0, Math.floor((event.occurredAtMs - state.activeBreakStartMs) / 1000));
      return {
        ...state,
        status: "running",
        accumulatedBreakSec: state.accumulatedBreakSec + breakSec,
        activeBreakStartMs: 0,
        nextSeq: state.nextSeq + 1,
      };
    }
    case "stop":
      return INITIAL_TIMER_STATE;
  }
}

export function replayTimerEvents(events: TimerEvent[]): TimerState {
  const sorted = [...events].sort((a, b) => a.seq - b.seq);
  if (sorted[0]?.eventType !== "start" || sorted[0].seq !== 0) return INITIAL_TIMER_STATE;
  let state = INITIAL_TIMER_STATE;
  for (const ev of sorted) {
    state = applyTimerEvent(state, ev);
  }
  return state;
}

export function breakDeadline(state: TimerState) {
  return state.status === "break" ? state.activeBreakStartMs + BREAK_LIMIT_MS : Infinity;
}

export function computeTimerSnapshot(state: TimerState, nowMs: number) {
  if (state.status === "idle" || state.startedAtMs <= 0) {
    return { focusSeconds: 0, breakSeconds: 0, reachedCap: false };
  }
  nowMs = Math.min(nowMs, breakDeadline(state));
  const activeBreakSec =
    state.status === "break" && state.activeBreakStartMs > 0 && nowMs >= state.activeBreakStartMs
      ? Math.floor((nowMs - state.activeBreakStartMs) / 1000)
      : 0;
  const focusSeconds = calcFocusSeconds(
    state.startedAtMs + state.accumulatedBreakSec * 1000,
    state.status === "break" ? state.activeBreakStartMs : nowMs,
    0,
    0
  );
  return {
    focusSeconds,
    breakSeconds: Math.floor(state.accumulatedBreakSec + activeBreakSec),
    reachedCap: focusSeconds >= MAX_FOCUS_SECONDS,
  };
}

export function createStartEvent(input: {
  userId: string;
  subject: string;
  activityId: string | null;
  nowMs: number;
}): TimerEvent {
  if (!input.subject.trim()) throw new Error("Subject is required to start timer");
  return {
    sessionId: generateDeterministicSessionId(input.userId, input.nowMs),
    eventType: "start",
    subject: input.subject.trim(),
    activityId: input.activityId,
    occurredAtMs: input.nowMs,
    seq: 0,
  };
}
