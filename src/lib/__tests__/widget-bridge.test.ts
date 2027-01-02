import { TimerServiceUnavailable } from "../server-timer";
import { describe, expect, it, vi } from "vitest";
import type { ActiveSession } from "../database.types";
import { canOfferPhoneTimer, changeLocalTimer, timerStatus, stopWidgetTimer, syncWidgetState, widgetStopped } from "../widget-bridge";

const native = vi.hoisted(() => ({ timerStatus: vi.fn(), localTimer: vi.fn(), stop: vi.fn(), checkStop: vi.fn(), syncState: vi.fn() }));
vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: () => "android" },
  registerPlugin: () => native,
}));

const row = {
  user_id: "alice", team_id: "original", session_id: "one", seq: 4,
} as ActiveSession;

describe("Android offline timer", () => {
  it("uses Android connectivity and keeps the session local through reconnect", async () => {
    vi.stubGlobal("navigator", { onLine: true });
    try {
      native.timerStatus.mockResolvedValueOnce({ online: false, teamId: "original" })
        .mockResolvedValueOnce({ online: true, local: true, active: row })
        .mockResolvedValueOnce({ online: true, local: true, pending: "SAVE_LOCAL" })
        .mockResolvedValueOnce({ online: true, active: row });
      expect((await timerStatus("alice")).offline).toBe(true);
      await changeLocalTimer("alice", {
        action: "start", subject: "Math", teamId: "original", sessionId: "one", activityId: null,
      });
      expect(native.localTimer).toHaveBeenLastCalledWith({
        action: "start", userId: "alice", teamId: "original", subject: "Math", seq: 0, sessionId: "one",
      });
      expect(await timerStatus("alice")).toMatchObject({ offline: false, local: true, active: row });
      await changeLocalTimer("alice", { action: "stop", observed: row });
      expect(native.localTimer).toHaveBeenLastCalledWith(expect.objectContaining({
        action: "stop", userId: "alice", teamId: "original", sessionId: "one", seq: 4,
      }));
      expect((await timerStatus("alice")).pendingStop).toBe(true);
      await expect(timerStatus("bob")).rejects.toThrow("Wrong timer owner");
      await expect(changeLocalTimer("bob", { action: "stop", observed: row })).rejects.toThrow("Wrong timer owner");
      expect(native.localTimer).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("Android Stop bridge", () => {
  it.each([true, false])("keeps the original team and sequence (offline %s)", async offline => {
    expect(await stopWidgetTimer(row, offline)).toBe(true);
    expect(native.stop).toHaveBeenLastCalledWith({
      userId: "alice", teamId: "original", sessionId: "one", seq: 4, offline,
    });
  });

  it("does not report a failed offline queue as saved", async () => {
    native.stop.mockRejectedValueOnce(new Error("Wrong account"));
    await expect(stopWidgetTimer(row, true)).rejects.toThrow("Wrong account");
  });

  it("checks an offline widget Stop without publishing the old app state", async () => {
    native.checkStop.mockResolvedValueOnce({ stopped: true });
    expect(await widgetStopped("alice", "one")).toBe(true);
    expect(native.checkStop).toHaveBeenCalledWith({ userId: "alice", sessionId: "one" });
    expect(native.syncState).not.toHaveBeenCalled();
  });

  it("reports a stale running snapshot after widget Stop", async () => {
    native.syncState.mockResolvedValueOnce({ stopped: true });
    expect(await syncWidgetState(row, { userId: "alice", teamId: "other" }, 300)).toBe(true);
  });
});

describe("Missing live timer service", () => {
  const idle = { offline: false, local: false, pendingStart: false, pendingStop: false,
    active: undefined, conflict: false, teamId: "original" };
  const unavailable = new TimerServiceUnavailable();
  it("only offers a local start for an idle phone and the specific missing RPC error", () => {
    expect(canOfferPhoneTimer(unavailable, idle)).toBe(true);
    expect(canOfferPhoneTimer(new Error("Denied"), idle)).toBe(false);
    expect(canOfferPhoneTimer(unavailable, undefined)).toBe(false);
    for (const blocked of [{active:row}, {pendingStop:true}, {pendingStart:true}, {conflict:true}, {local:true}, {offline:true}]) {
      expect(canOfferPhoneTimer(unavailable, {...idle, ...blocked})).toBe(false);
    }
  });
});
