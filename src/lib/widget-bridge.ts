import { Capacitor, registerPlugin } from "@capacitor/core";
import type { TimerState } from "./timer-machine";

export interface WidgetPendingStop {
  id: string;
  user_id?: string | null;
  team_id?: string | null;
  subject: string;
  started_at_ms: number;
  ended_at_ms: number;
  focus_seconds: number;
  break_seconds: number;
  break_count: number;
}

export interface WidgetOwner {
  userId: string;
  teamId: string;
}

export function pendingStopMatchesOwner(
  item: Pick<WidgetPendingStop, "user_id" | "team_id">,
  current: WidgetOwner
): boolean {
  return (
    Boolean(item.user_id) &&
    Boolean(item.team_id) &&
    item.user_id === current.userId &&
    item.team_id === current.teamId
  );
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
    userId: string;
    teamId: string;
  }): Promise<void>;
  drainPendingStops(): Promise<{ items: WidgetPendingStop[] }>;
  ackPendingStop(options: { id: string }): Promise<void>;
}

const RoostWidget = registerPlugin<RoostWidgetNative>("RoostWidget");

export async function syncWidgetState(
  state: TimerState,
  subjects: string[],
  todayFocusSec: number,
  owner: WidgetOwner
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
      userId: owner.userId,
      teamId: owner.teamId,
    });
  } catch (err) {
    console.error("Widget syncState failed:", err);
  }
}

export async function drainWidgetPendingStops(
  saveStop: (item: WidgetPendingStop) => Promise<void>,
  owner: WidgetOwner
): Promise<number> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") return 0;
  let saved = 0;
  try {
    const { items } = await RoostWidget.drainPendingStops();
    for (const item of items ?? []) {
      if (!pendingStopMatchesOwner(item, owner)) {
        console.warn("Skipping widget pending stop belonging to a different or unknown owner:", item.id);
        continue;
      }
      await saveStop(item);
      await RoostWidget.ackPendingStop({ id: item.id });
      saved++;
    }
  } catch (err) {
    console.error("Widget pending stops drain failed:", err);
  }
  return saved;
}
