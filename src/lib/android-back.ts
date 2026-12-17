import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { toast } from "sonner";

const INACTIVE_PATHS = new Set(["/login", "/signin", "/signup", "/loading"]);
const EXIT_WINDOW_MS = 2000;

export type BackAction = "noop" | "close-overlay" | "go-back" | "prompt-exit" | "exit";

export function resolveAndroidBackAction(input: {
  nowMs: number;
  lastExitPromptMs: number | null;
  pathname: string;
  hasOpenOverlay: boolean;
  canGoBack: boolean;
}): BackAction {
  if (INACTIVE_PATHS.has(input.pathname)) return "noop";
  if (input.hasOpenOverlay) return "close-overlay";
  if (input.pathname !== "/" && input.canGoBack) return "go-back";
  if (input.lastExitPromptMs !== null && input.nowMs - input.lastExitPromptMs <= EXIT_WINDOW_MS) {
    return "exit";
  }
  return "prompt-exit";
}

function findTopmostOpenOverlay(): HTMLElement | null {
  const selectors = [
    '[role="dialog"][data-state="open"]',
    '[role="alertdialog"][data-state="open"]',
    '[role="menu"][data-state="open"]',
    '[role="listbox"][data-state="open"]',
    '[data-vaul-drawer][data-state="open"]',
  ];
  const open = document.querySelectorAll<HTMLElement>(selectors.join(","));
  return open.length > 0 ? open[open.length - 1] : null;
}

export function installAndroidBackHandler(getPathname: () => string, goBack: () => void): () => void {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") {
    return () => {};
  }

  let lastExitPromptMs: number | null = null;
  const listenerPromise = App.addListener("backButton", ({ canGoBack }) => {
    const overlay = findTopmostOpenOverlay();
    const nowMs = Date.now();
    const action = resolveAndroidBackAction({
      nowMs,
      lastExitPromptMs,
      pathname: getPathname(),
      hasOpenOverlay: overlay !== null,
      canGoBack,
    });

    if (action === "close-overlay" && overlay) {
      overlay.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      return;
    }
    if (action === "go-back") {
      goBack();
      return;
    }
    if (action === "prompt-exit") {
      lastExitPromptMs = nowMs;
      toast("Press back again to exit", { id: "android-exit", duration: EXIT_WINDOW_MS });
      return;
    }
    if (action === "exit") {
      void App.exitApp();
    }
  });

  return () => {
    void listenerPromise.then((h) => h.remove());
  };
}
