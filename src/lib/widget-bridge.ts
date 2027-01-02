import { Capacitor, registerPlugin } from "@capacitor/core";
import { TimerServiceUnavailable, type TimerCommand } from "./server-timer";
import type { ActiveSession } from "./database.types";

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

interface WidgetStatus {
  online: boolean;
  local: boolean;
  teamId: string;
  pending: string;
  conflict: boolean;
  active?: ActiveSession;
}

interface RoostWidgetNative {
  localTimer(options: WidgetOwner & {
    sessionId: string; seq: number; action: TimerCommand["action"]; subject: string;
  }): Promise<void>;
  timerStatus(options: { userId: string }): Promise<WidgetStatus>;
  refreshDaily(): Promise<void>;
  checkStop(options: { userId: string; sessionId: string }): Promise<{ stopped: boolean } | undefined>;
  stop(options: WidgetOwner & { sessionId: string; seq: number; offline: boolean }): Promise<void>;
  syncState(options: WidgetOwner & { active: ActiveSession | null; observedAt: number }): Promise<{ stopped?: boolean } | undefined>;
}

const RoostWidget = registerPlugin<RoostWidgetNative>("RoostWidget");

export async function timerStatus(userId: string) {
  const status = Capacitor.getPlatform() === "android" ? await RoostWidget.timerStatus({ userId }) : null;
  if (status?.active && status.active.user_id !== userId) throw new Error("Wrong timer owner");
  return {
    offline: Boolean(status && (!navigator.onLine || !status.online)),
    local: status?.local ?? false,
    teamId: status?.teamId,
    pendingStop: ["STOP", "OFFLINE_STOP", "SAVE_LOCAL"].includes(status?.pending ?? ""),
    pendingStart: status?.pending === "START",
    conflict: status?.conflict ?? false,
    active: status?.active,
  };
}

// A missing RPC is not proof that another device is idle. Offer only an explicit phone session.
export function canOfferPhoneTimer(error: unknown, device: Awaited<ReturnType<typeof timerStatus>> | undefined) {
  return Capacitor.getPlatform() === "android" && error instanceof TimerServiceUnavailable &&
    !!device && !device.active && !device.local && !device.conflict && !device.pendingStart &&
    !device.pendingStop && !device.offline;
}

export async function changeLocalTimer(userId: string, command: TimerCommand) {
  if (Capacitor.getPlatform() !== "android") throw new Error("Reconnect to start a timer.");
  if (command.action !== "start" && command.observed.user_id !== userId) throw new Error("Wrong timer owner");
  const row = command.action === "start" ? {
    teamId: command.teamId, sessionId: command.sessionId, subject: command.subject, seq: 0,
  } : {
    teamId: command.observed.team_id, sessionId: command.observed.session_id,
    subject: command.observed.subject, seq: command.observed.seq,
  };
  await RoostWidget.localTimer({ userId, action: command.action, ...row });
}

export async function widgetStopped(userId: string, sessionId: string) {
  if (Capacitor.getPlatform() !== "android") return false;
  return (await RoostWidget.checkStop({ userId, sessionId }))?.stopped ?? false;
}

export async function stopWidgetTimer(row: ActiveSession, offline: boolean) {
  if (Capacitor.getPlatform() !== "android") return false;
  await RoostWidget.stop({
    userId: row.user_id, teamId: row.team_id, sessionId: row.session_id, seq: row.seq, offline,
  });
  return true;
}

export async function syncWidgetState(active: ActiveSession | null, owner: WidgetOwner, observedAt: number) {
  if (Capacitor.getPlatform() !== "android") return;
  try {
    return (await RoostWidget.syncState({ ...owner, active, observedAt }))?.stopped;
  } catch {
    console.error("Widget snapshot unavailable");
  }
}

export function refreshDailyWidgets() {
  if (Capacitor.getPlatform() === "android") {
    void RoostWidget.refreshDaily().catch(() => console.warn("Daily widget refresh unavailable"));
  }
}
