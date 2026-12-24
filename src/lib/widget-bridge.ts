import { Capacitor, registerPlugin } from "@capacitor/core";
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

interface RoostWidgetNative {
  syncState(options: WidgetOwner & { active: ActiveSession | null; observedAt: number }): Promise<void>;
}

const RoostWidget = registerPlugin<RoostWidgetNative>("RoostWidget");

export async function syncWidgetState(active: ActiveSession | null, owner: WidgetOwner, observedAt: number) {
  if (Capacitor.getPlatform() !== "android") return;
  try {
    await RoostWidget.syncState({ ...owner, active, observedAt });
  } catch {
    console.error("Widget snapshot unavailable");
  }
}
