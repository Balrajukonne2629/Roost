/**
 * Android Hardware Back Button — Single-Listener Navigation Controller.
 *
 * Registers exactly ONE Capacitor `backButton` listener on mount.
 * Reads current state from refs (not closure captures) so the listener
 * is never re-registered and never goes stale.
 *
 * Priority:
 * 1. Close topmost modal/dialog/sheet (Escape dispatch)
 * 2. Close mobile navigation drawer
 * 3. Pop router history (preserves stack: Timer→Vault→Calendar→Dashboard)
 * 4. On Dashboard: double-back-to-exit with toast
 *
 * Web builds: hook is a no-op (Capacitor guard).
 * SSR: hook is a no-op (typeof window guard).
 */

import { useEffect, useRef } from "react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { toast } from "sonner";

// ponytail: global counter for debug verification — remove after physical device test passes
let _activeListenerCount = 0;

export function useAndroidNavigationController(
  mobileOpen: boolean,
  setMobileOpen: (open: boolean) => void
) {
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  // Mutable refs so the single listener always reads fresh values
  const pathnameRef = useRef(pathname);
  const mobileOpenRef = useRef(mobileOpen);
  const setMobileOpenRef = useRef(setMobileOpen);
  const routerRef = useRef(router);
  const lastBackPressRef = useRef(0);

  // Keep refs in sync on every render — no effect, no re-registration
  pathnameRef.current = pathname;
  mobileOpenRef.current = mobileOpen;
  setMobileOpenRef.current = setMobileOpen;
  routerRef.current = router;

  useEffect(() => {
    if (typeof window === "undefined") return;

    const capacitor = (window as any).Capacitor;
    if (!capacitor?.isNativePlatform?.()) return;

    const pluginApp = capacitor.Plugins?.App;
    if (!pluginApp) return;

    // Register exactly one listener
    let removed = false;
    let handle: any = null;

    const listenerPromise = pluginApp.addListener("backButton", () => {
      const currentPath = pathnameRef.current;
      const drawerOpen = mobileOpenRef.current;
      const r = routerRef.current;

      console.log("[Android Back] pressed", {
        pathname: currentPath,
        drawerOpen,
        activeListeners: _activeListenerCount,
      });

      // Priority 1: Close topmost modal / dialog / sheet
      // Target only actual overlay dialogs — NOT tabs, accordions, or dropdown subtriggers
      const overlay = document.querySelector(
        '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'
      );
      if (overlay) {
        console.log("[Android Back] P1: closing dialog");
        document.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })
        );
        return;
      }

      // Priority 2: Close drawer
      if (drawerOpen) {
        console.log("[Android Back] P2: closing drawer");
        setMobileOpenRef.current(false);
        return;
      }

      // Priority 3: Pop history stack if we can go back
      if (currentPath !== "/" && currentPath !== "/dashboard") {
        console.log("[Android Back] P3: history back from", currentPath);
        // router.history wraps the browser History API —
        // if there's a previous entry the router pushed, go back to it.
        // Otherwise fall back to dashboard.
        try {
          r.history.back();
        } catch {
          r.navigate({ to: "/" });
        }
        return;
      }

      // Priority 4: Double-back exit on Dashboard
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        console.log("[Android Back] P4: exit app");
        pluginApp.exitApp();
      } else {
        lastBackPressRef.current = now;
        console.log("[Android Back] P4: toast — press again to exit");
        toast("Press back again to exit");
      }
    });

    console.log("[PROBE_TRACE] addListener return:", listenerPromise);
    console.log("[PROBE_TRACE] typeof:", typeof listenerPromise);
    console.log("[PROBE_TRACE] constructor:", (listenerPromise as any)?.constructor?.name);
    console.log("[PROBE_TRACE] keys:", Object.keys(listenerPromise ?? {}));
    console.log("[PROBE_TRACE] has then:", typeof (listenerPromise as any)?.then);
    console.log("[PROBE_TRACE] has remove:", typeof (listenerPromise as any)?.remove);

    if (listenerPromise && typeof (listenerPromise as any).then === "function") {
      (listenerPromise as any).then((h: any) => {
        if (removed) {
          h?.remove?.();
        } else {
          handle = h;
          _activeListenerCount++;
          console.log("[Android Back] listener registered (Promise). Active count:", _activeListenerCount);
        }
      });
    } else if (listenerPromise && typeof (listenerPromise as any).remove === "function") {
      handle = listenerPromise;
      _activeListenerCount++;
      console.log("[Android Back] listener registered (Sync). Active count:", _activeListenerCount);
    }

    return () => {
      removed = true;
      if (handle) {
        handle.remove?.();
        _activeListenerCount--;
        console.log("[Android Back] listener removed. Active count:", _activeListenerCount);
      } else if (listenerPromise && typeof (listenerPromise as any).then === "function") {
        (listenerPromise as any).then((h: any) => {
          h?.remove?.();
        });
      }
    };
    // Empty deps — register once, never re-register
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
