/**
 * Roost Android Home-Screen Widget Bridge
 *
 * Synchronizes study session status, timer timestamps, and pre-computed
 * analytics snapshots with the native Android Jetpack Glance widgets.
 * Maintains single source of truth between React/TS and native widgets.
 */

import { Capacitor, registerPlugin } from "@capacitor/core";
import { supabase } from "@/integrations/supabase/client";
import { MAX_FOCUS_SECONDS } from "@/lib/session-lifecycle";

export interface WidgetBreakdownItem {
  name: string;
  totalFocusSeconds: number;
  sessionCount: number;
  percent: number;
}

export interface WidgetSessionState {
  userId?: string | null;
  status: string;
  subject: string;
  sessionStart?: string | null;
  breakStart?: string | null;
  accumulatedBreakSec: number;
  elapsedFocusSeconds: number;
  todayFocusSeconds: number;
  streakDays: number;
  isAuthenticated: boolean;
}

interface IRoostWidgetPlugin {
  updateCredentials(options: {
    userId?: string | null;
    userName?: string | null;
    token?: string | null;
    supabaseUrl?: string | null;
    supabaseAnonKey?: string | null;
  }): Promise<{ success: boolean }>;

  updateSessionState(options: {
    status: string;
    subject: string;
    sessionStart?: string | null;
    breakStart?: string | null;
    accumulatedBreakSec?: number;
    activityId?: string | null;
    suggestedSubjects?: string[];
  }): Promise<{ success: boolean }>;

  updateAnalytics(options: {
    todayFocusSeconds: number;
    streakDays: number;
    breakdown: WidgetBreakdownItem[];
  }): Promise<{ success: boolean }>;

  updateSuggestedSubjects(options: {
    suggestedSubjects: string[];
  }): Promise<{ success: boolean }>;

  getWidgetSessionState(): Promise<WidgetSessionState>;
  getPendingFinalizedSession(): Promise<{ hasPending: boolean; sessionJson?: string }>;
  clearPendingFinalizedSession(): Promise<{ success: boolean }>;
}

const NativeWidgetPlugin = registerPlugin<IRoostWidgetPlugin>("RoostWidget");

class RoostWidgetBridge {
  private isNative: boolean = Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
  private lastSessionSync: string = "";

  public async syncCredentials(userId?: string | null, userName?: string | null): Promise<void> {
    if (!this.isNative) return;
    try {
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || "";
      const supabaseAnonKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "";
      await NativeWidgetPlugin.updateCredentials({
        userId: userId || null,
        userName: userName || null,
        supabaseUrl: supabaseUrl || null,
        supabaseAnonKey: supabaseAnonKey || null,
      });
    } catch (err) {
      console.warn("[RoostWidgetBridge] updateCredentials failed:", err);
    }
  }

  public async syncSession(
    status: string,
    subject: string,
    sessionStart?: string | null,
    breakStart?: string | null,
    accumulatedBreakSec: number = 0,
    activityId?: string | null,
    suggestedSubjects?: string[]
  ): Promise<void> {
    if (!this.isNative) return;
    const syncKey = `${status}_${subject}_${sessionStart}_${breakStart}_${accumulatedBreakSec}`;
    if (this.lastSessionSync === syncKey) return;
    this.lastSessionSync = syncKey;

    try {
      await NativeWidgetPlugin.updateSessionState({
        status,
        subject: subject || "Study Session",
        sessionStart: sessionStart || null,
        breakStart: breakStart || null,
        accumulatedBreakSec: accumulatedBreakSec || 0,
        activityId: activityId || null,
        ...(suggestedSubjects !== undefined ? { suggestedSubjects } : {}),
      });
    } catch (err) {
      console.warn("[RoostWidgetBridge] updateSessionState failed:", err);
    }
  }

  public async syncAnalytics(
    todayFocusSeconds: number,
    breakdownItems: Array<{ name: string; totalFocusSeconds: number; sessionCount: number }>,
    streakDays: number = 0
  ): Promise<void> {
    if (!this.isNative) return;
    try {
      const totalSec = breakdownItems.reduce((acc, item) => acc + item.totalFocusSeconds, 0);
      const formattedBreakdown: WidgetBreakdownItem[] = breakdownItems.map((item) => ({
        name: item.name,
        totalFocusSeconds: Math.min(MAX_FOCUS_SECONDS, item.totalFocusSeconds),
        sessionCount: item.sessionCount,
        percent: totalSec > 0 ? Math.round((item.totalFocusSeconds / totalSec) * 100) : 0,
      }));

      await NativeWidgetPlugin.updateAnalytics({
        todayFocusSeconds: Math.round(todayFocusSeconds),
        streakDays,
        breakdown: formattedBreakdown,
      });
    } catch (err) {
      console.warn("[RoostWidgetBridge] updateAnalytics failed:", err);
    }
  }

  public async syncSuggestedSubjects(subjects: string[]): Promise<void> {
    if (!this.isNative || !subjects?.length) return;
    try {
      await NativeWidgetPlugin.updateSuggestedSubjects({ suggestedSubjects: subjects });
    } catch (err) {
      console.warn("[RoostWidgetBridge] updateSuggestedSubjects failed:", err);
    }
  }

  public async getWidgetSessionState(): Promise<WidgetSessionState | null> {
    if (!this.isNative) return null;
    try {
      return await NativeWidgetPlugin.getWidgetSessionState();
    } catch (err) {
      console.warn("[RoostWidgetBridge] getWidgetSessionState failed:", err);
      return null;
    }
  }

  public async getPendingFinalizedSession(): Promise<{ hasPending: boolean; sessionJson?: string } | null> {
    if (!this.isNative) return null;
    try {
      return await NativeWidgetPlugin.getPendingFinalizedSession();
    } catch (err) {
      console.warn("[RoostWidgetBridge] getPendingFinalizedSession failed:", err);
      return null;
    }
  }

  public async clearPendingFinalizedSession(): Promise<void> {
    if (!this.isNative) return;
    try {
      await NativeWidgetPlugin.clearPendingFinalizedSession();
    } catch (err) {
      console.warn("[RoostWidgetBridge] clearPendingFinalizedSession failed:", err);
    }
  }
}

export const roostWidgetBridge = new RoostWidgetBridge();

