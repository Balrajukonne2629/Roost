import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { toast } from "sonner";
import { widgetStopped } from "./widget-bridge";

export async function notifyUser(title: string, body: string, userId: string, sessionId: string): Promise<void> {
  toast.info(title, { description: body });

  if (Capacitor.isNativePlatform()) {
    try {
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display !== "granted") {
        const req = await LocalNotifications.requestPermissions();
        if (req.display !== "granted") return;
      }
      await LocalNotifications.schedule({
        notifications: [
          {
            // Reserved for the timer checkpoint in RoostWidgetProviders.kt.
            id: 2_100_000_001,
            title,
            body,
          },
        ],
      });
      // Stop may have happened while the permission dialog was open.
      await widgetStopped(userId, sessionId);
    } catch (err) {
      console.error("Local notification failed:", err);
    }
    return;
  }

  if (typeof Notification !== "undefined") {
    if (Notification.permission === "granted") {
      new Notification(title, { body });
    } else if (Notification.permission === "default") {
      const p = await Notification.requestPermission();
      if (p === "granted") new Notification(title, { body });
    }
  }
}
