import { Capacitor, registerPlugin } from "@capacitor/core";
import type { TimerState } from "./timer-machine";

export interface WidgetPendingStop {
  id: string;
  subject: string;
  started_at_ms: number;
  ended_at_ms: number;
  focus_seconds: number;
  break_seconds: number;
  break_count: number;
}

interface RoostWidgetNative {
  syncState(options: {
    status: string;
    sessionId: string;
    startedAtMs: number;
    accumulatedBreakMs: number;
    activeBreakStartMs: number;
    breakCount: number;
    runningSubject: string;
    subjects: string[];
    todayFocusSec: number;
  }): Promise<void>;
  drainPendingStops(): Promise<{ items: WidgetPendingStop[] }>;
  ackPendingStop(options: { id: string }): Promise<void>;
}

const RoostWidget = registerPlugin<RoostWidgetNative>("RoostWidget");

export async function syncWidgetState(
  state: TimerState,
  subjects: string[],
  todayFocusSec: number
): Promise<void> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") return;
  try {
    await RoostWidget.syncState({
      status: state.status,
      sessionId: state.sessionId ?? "",
      startedAtMs: state.startedAtMs,
      accumulatedBreakMs: state.accumulatedBreakSec * 1000,
      activeBreakStartMs: state.activeBreakStartMs,
      breakCount: state.breakCount,
      runningSubject: state.subject || "Focus",
      subjects,
      todayFocusSec,
    });
  } catch (err) {
    console.error("Widget syncState failed:", err);
  }
}

export async function drainWidgetPendingStops(
  saveStop: (item: WidgetPendingStop) => Promise<void>
): Promise<number> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") return 0;
  let saved = 0;
  try {
    const { items } = await RoostWidget.drainPendingStops();
    for (const item of items ?? []) {
      await saveStop(item);
      await RoostWidget.ackPendingStop({ id: item.id });
      saved++;
    }
  } catch (err) {
    console.error("Widget pending stops drain failed:", err);
  }
  return saved;
}
