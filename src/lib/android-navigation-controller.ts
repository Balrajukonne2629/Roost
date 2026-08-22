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
  setMobileOpen: (open: boolean) => void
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
    if (typeof window === "undefined") return;

    const capacitor = (window as any).Capacitor;
    if (!capacitor?.isNativePlatform?.()) return;

    const pluginApp = capacitor.Plugins?.App;
    if (!pluginApp) return;

    // 1. Cold start launch URL
    pluginApp.getLaunchUrl?.().then((launchData: { url?: string } | null) => {
      if (launchData?.url) {
        const dest = parseDeepLinkPath(launchData.url);
        if (dest && dest !== "/") routerRef.current.navigate({ to: dest as any });
      }
    }).catch(() => {});

    // 2. Warm start app URL open
    const urlPromise = pluginApp.addListener?.("appUrlOpen", (event: { url: string }) => {
      const dest = parseDeepLinkPath(event.url);
      if (dest) routerRef.current.navigate({ to: dest as any });
    });

    // 3. Back button navigation
    const backPromise = pluginApp.addListener?.("backButton", () => {
      // Priority 1: Close topmost modal / dialog / sheet
      const overlay = document.querySelector(
        '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'
      );
      if (overlay) {
        document.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })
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
        try { r.history.back(); } catch { r.navigate({ to: "/" as any }); }
        return;
      }

      // Priority 4: Double-back exit on Dashboard
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        pluginApp.exitApp?.();
      } else {
        lastBackPressRef.current = now;
        toast("Press back again to exit");
      }
    });

    return () => {
      urlPromise?.then((h: any) => h?.remove?.());
      backPromise?.then((h: any) => h?.remove?.());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
