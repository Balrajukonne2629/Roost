/**
 * Android-First Platform Boot Manager.
 *
 * Registers platform-specific storage adapters, network status providers, and timer notification providers.
 * Handles Android lifecycle events (background, resume, restart) to ensure the SyncEngine behaves correctly.
 */

import { setStorageAdapter, getStorageAdapter } from "@/lib/offline/platform-storage.adapter";
import { networkStatusService } from "@/lib/offline/use-network-status";
import { timerNotificationService } from "@/lib/services/timer-notification.service";
import { syncEngine } from "@/lib/offline/sync-engine";

export function isCapacitorAndroid(): boolean {
  if (typeof window === "undefined") return false;
  return !!(window as any).Capacitor?.isNativePlatform?.();
}

export function initializeAndroidPlatform(): void {
  if (typeof window === "undefined") return;

  // 1. Log boot phase
  console.log("[Roost Android Boot] Initializing Android-first runtime platform...");

  // 2. Register Storage Engine
  // (In native build, inject SQLite or Capacitor Preferences adapter)
  const currentStorage = getStorageAdapter();
  setStorageAdapter(currentStorage);

  // 3. Register Android Lifecycle Listeners
  if (isCapacitorAndroid()) {
    const capacitor = (window as any).Capacitor;

    // Add App State Listeners if Capacitor App plugin is loaded
    if (capacitor.Plugins?.App) {
      capacitor.Plugins.App.addListener("appStateChange", (state: { isActive: boolean }) => {
        if (state.isActive) {
          console.log("[Roost Android Boot] App resumed from background. Triggering SyncEngine queue check...");
          syncEngine.processQueue();
        } else {
          console.log("[Roost Android Boot] App entering background...");
        }
      });

      // Handle native Android deep links (appUrlOpen)
      capacitor.Plugins.App.addListener("appUrlOpen", (event: { url: string }) => {
        console.log("[Roost Android Boot] App URL opened:", event.url);
        try {
          const urlObj = new URL(event.url);
          const pathname = urlObj.pathname + urlObj.search + urlObj.hash;
          if (pathname) {
            window.location.href = pathname;
          }
        } catch {
          // Ignore invalid URL
        }
      });
    }
  } else {
    // Web fallback for visibility changes
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        syncEngine.processQueue();
      }
    });
  }

  console.log("[Roost Android Boot] Platform initialization complete.");
}

// Auto-run initialization during startup
initializeAndroidPlatform();
