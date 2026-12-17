import { describe, expect, it } from "vitest";
import { resolveAndroidBackAction } from "../android-back";

describe("android-back (R-UI-03)", () => {
  it("is inactive on loading and sign-in screens", () => {
    expect(
      resolveAndroidBackAction({
        nowMs: 1000,
        lastExitPromptMs: null,
        pathname: "/signin",
        hasOpenOverlay: true,
        canGoBack: true,
      })
    ).toBe("noop");
    expect(
      resolveAndroidBackAction({
        nowMs: 1000,
        lastExitPromptMs: null,
        pathname: "/loading",
        hasOpenOverlay: false,
        canGoBack: false,
      })
    ).toBe("noop");
  });

  it("closes topmost open overlay before navigating back", () => {
    expect(
      resolveAndroidBackAction({
        nowMs: 1000,
        lastExitPromptMs: null,
        pathname: "/tasks",
        hasOpenOverlay: true,
        canGoBack: true,
      })
    ).toBe("close-overlay");
  });

  it("navigates back when on a sub-route without overlays", () => {
    expect(
      resolveAndroidBackAction({
        nowMs: 1000,
        lastExitPromptMs: null,
        pathname: "/tasks",
        hasOpenOverlay: false,
        canGoBack: true,
      })
    ).toBe("go-back");
  });

  it("prompts once on home screen and exits on second press within 2 seconds", () => {
    expect(
      resolveAndroidBackAction({
        nowMs: 1000,
        lastExitPromptMs: null,
        pathname: "/",
        hasOpenOverlay: false,
        canGoBack: false,
      })
    ).toBe("prompt-exit");

    expect(
      resolveAndroidBackAction({
        nowMs: 2500,
        lastExitPromptMs: 1000,
        pathname: "/",
        hasOpenOverlay: false,
        canGoBack: false,
      })
    ).toBe("exit");

    expect(
      resolveAndroidBackAction({
        nowMs: 3500,
        lastExitPromptMs: 1000,
        pathname: "/",
        hasOpenOverlay: false,
        canGoBack: false,
      })
    ).toBe("prompt-exit");
  });
});
