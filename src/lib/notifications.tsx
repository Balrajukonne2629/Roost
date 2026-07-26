import { useCallback, useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { androidLocalNotificationsService } from "@/lib/services/android-local-notifications.service";

// Per-device preference for OS mention notifications. localStorage matches the
// permission model (device-scoped) so we don't ship notifications to a browser
// where the user hasn't granted permission.
const PREF_KEY = "hive:notify:mentions";

type Permission = "default" | "granted" | "denied" | "unsupported";

function readPref(): boolean {
  if (typeof window === "undefined") return true;
  return localStorage.getItem(PREF_KEY) !== "0";
}

function writePref(v: boolean) {
  if (typeof window === "undefined") return;
  localStorage.setItem(PREF_KEY, v ? "1" : "0");
}

function currentPermission(): Permission {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission as Permission;
}

export function useMentionNotifications() {
  const [permission, setPermission] = useState<Permission>(() => currentPermission());
  const [enabled, setEnabled] = useState<boolean>(() => readPref());

  useEffect(() => {
    // Some browsers fire visibility events when permission changes; refresh on focus.
    const refresh = () => setPermission(currentPermission());
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);

  const request = useCallback(async () => {
    if (!("Notification" in window)) return "unsupported" as Permission;
    const result = await Notification.requestPermission();
    setPermission(result as Permission);
    return result as Permission;
  }, []);

  const enable = useCallback(async () => {
    const p = permission === "granted" ? "granted" : await request();
    if (p === "granted") {
      writePref(true);
      setEnabled(true);
    }
    return p;
  }, [permission, request]);

  const disable = useCallback(() => {
    writePref(false);
    setEnabled(false);
  }, []);

  return { permission, enabled, enable, disable };
}

export interface MentionNotifyInput {
  senderName: string;
  preview: string;
  avatarUrl?: string | null;
  tag?: string;
  onClick?: () => void;
}

/**
 * Fire an OS notification for an @mention. Silently no-ops if unsupported,
 * denied, disabled, or the tab is currently visible (in-app toast covers that).
 */
export function notifyMention(input: MentionNotifyInput): boolean {
  if (typeof window === "undefined") return false;

  if (Capacitor.isNativePlatform()) {
    androidLocalNotificationsService.scheduleLocalNotification({
      id: input.tag || `mention-${Date.now()}`,
      type: "team_mention",
      title: `${input.senderName} mentioned you`,
      description: input.preview,
      user_id: "system",
      read: false,
      entity_type: "team",
      created_at: new Date().toISOString(),
    });
    return true;
  }

  if (!("Notification" in window)) return false;
  if (Notification.permission !== "granted") return false;
  if (!readPref()) return false;
  if (document.visibilityState === "visible" && document.hasFocus()) return false;

  try {
    const n = new Notification(`${input.senderName} mentioned you`, {
      body: input.preview,
      tag: input.tag ?? "hive-mention",
      icon: input.avatarUrl || "/favicon.ico",
      badge: "/favicon.ico",
      renotify: true,
    } as NotificationOptions & { renotify?: boolean });
    n.onclick = () => {
      window.focus();
      input.onClick?.();
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}
