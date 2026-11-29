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
import { Capacitor, type PluginListenerHandle } from "@capacitor/core";
import { App } from "@capacitor/app";

export function parseDeepLinkPath(urlStr: string): string | null {
  if (!urlStr) return null;
  try {
    const normalized = urlStr.replace(/^roost:\/\/(?:app)?\/?/, "https://roost.app/");
    const pathname = new URL(normalized).pathname;
    const finalPath = pathname.startsWith("/") ? pathname : `/${pathname}`;
    if (finalPath === "/dashboard" || finalPath === "/home" || finalPath === "/app") return "/";
    return finalPath;
  } catch {
    return "/";
  }
}

export function useAndroidNavigationController(
  mobileOpen: boolean,
  setMobileOpen: (open: boolean) => void,
) {
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const pathnameRef = useRef(pathname);
  const mobileOpenRef = useRef(mobileOpen);
  const setMobileOpenRef = useRef(setMobileOpen);
  const routerRef = useRef(router);
  const lastBackPressRef = useRef(0);

  pathnameRef.current = pathname;
  mobileOpenRef.current = mobileOpen;
  setMobileOpenRef.current = setMobileOpen;
  routerRef.current = router;

  useEffect(() => {
    if (typeof window === "undefined" || !Capacitor.isNativePlatform()) return;

    let urlHandle: PluginListenerHandle | null = null;
    let backHandle: PluginListenerHandle | null = null;
    let isMounted = true;

    // 1. Cold start launch URL
    App.getLaunchUrl()
      .then((launchData) => {
        if (isMounted && launchData?.url) {
          const dest = parseDeepLinkPath(launchData.url);
          if (dest && dest !== "/") routerRef.current.navigate({ to: dest as never });
        }
      })
      .catch(() => {});

    // 2. Warm start app URL open
    App.addListener("appUrlOpen", (event) => {
      const dest = parseDeepLinkPath(event.url);
      if (dest) routerRef.current.navigate({ to: dest as never });
    })
      .then((handle) => {
        if (isMounted) {
          urlHandle = handle;
        } else {
          void handle.remove();
        }
      })
      .catch(() => {});

    // 3. Back button navigation
    App.addListener("backButton", () => {
      // Priority 1: Close topmost modal / dialog / sheet
      const overlay = document.querySelector(
        '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]',
      );
      if (overlay) {
        document.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
        );
        return;
      }

      // Priority 2: Close drawer
      if (mobileOpenRef.current) {
        setMobileOpenRef.current(false);
        return;
      }

      // Priority 3: Pop history stack if we can go back
      const currentPath = pathnameRef.current;
      const r = routerRef.current;
      if (currentPath !== "/" && currentPath !== "/dashboard") {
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
        void App.exitApp();
      } else {
        lastBackPressRef.current = now;
        toast("Press back again to exit");
      }
    })
      .then((handle) => {
        if (isMounted) {
          backHandle = handle;
        } else {
          void handle.remove();
        }
      })
      .catch(() => {});

    return () => {
      isMounted = false;
      if (urlHandle) void urlHandle.remove();
      if (backHandle) void backHandle.remove();
    };
  }, []);
}
