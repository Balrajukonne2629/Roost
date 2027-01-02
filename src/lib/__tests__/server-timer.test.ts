import { describe, expect, it, vi } from "vitest";
import type { ActiveSession } from "../database.types";
import { TimerServiceUnavailable, changeTimer, readTimer, savedSummary, timerDeadline, timerState, type TimerCommand } from "../server-timer";
import { computeTimerSnapshot } from "../timer-machine";
import { formatFocusMinutes } from "../../components/timer-duration";

const user = "owner";
const start = Date.UTC(2026, 1, 20, 10);
const at = (seconds: number) => new Date(start + seconds * 1000).toISOString();
const running: ActiveSession = {
  session_id: "session", user_id: user, team_id: "alpha", subject: "Math", activity_id: null,
  started_at: at(0), state: "studying", state_since: at(0), seq: 0, break_count: 0, breaks: "00:00:00",
};
const paused: ActiveSession = { ...running, state: "break", state_since: at(60), seq: 1, break_count: 1 };
const resumed: ActiveSession = {
  ...paused, state: "studying", state_since: at(90.5), seq: 2, breaks: "00:00:30.500000",
};
const begin: TimerCommand = {
  action: "start", teamId: "alpha", sessionId: "session", subject: "Math", activityId: null,
};
function fixture() {
  const rpc = vi.fn();
  const client = { rpc } as unknown as Parameters<typeof changeTimer>[0];
  return { client, rpc };
}

describe("server timer", () => {
  it("distinguishes sub-minute sessions from zero and whole minutes", () => {
    expect([0, 1, 59, 60, 90].map(formatFocusMinutes)).toEqual(["0m", "<1m", "<1m", "1m", "2m"]);
  });

  it("starts with a stable ID and retries without supplying a device timestamp", async () => {
    const { client, rpc } = fixture();
    rpc.mockResolvedValue({ data: running });
    for (let i = 0; i < 2; i++) {
      expect(await changeTimer(client, user, begin)).toEqual(running);
      expect(rpc).toHaveBeenNthCalledWith(i + 1, "start_session", {
        p_session_id: "session", p_team_id: "alpha", p_activity_id: null, p_subject: "Math",
      });
    }
  });

  it.each([
    { action: "break", observed: running, name: "take_break", response: paused },
    { action: "resume", observed: paused, name: "resume_session", response: resumed },
    { action: "stop", observed: resumed, name: "stop_session", response: "session" },
  ] as const)("$action sends the observed sequence even on retry", async ({ action, observed, name, response }) => {
    const { client, rpc } = fixture();
    const command = { action, observed };
    rpc.mockRejectedValueOnce(new Error("Lost response")).mockResolvedValueOnce({ data: response });
    await expect(changeTimer(client, user, command)).rejects.toThrow("Lost response");
    const result = await changeTimer(client, user, command);
    expect(result).toEqual(action === "stop" ? null : response);
    expect(rpc.mock.calls).toEqual(Array(2).fill([name, { p_session_id: "session", p_expected_seq: observed.seq }]));
  });

  it.each(["break", "resume", "stop"] as const)("rejects stale %s without replaying a new sequence", async action => {
    const { client, rpc } = fixture();
    rpc.mockResolvedValueOnce({ error: { code: "22023", message: "Stale timer transition" } })
      .mockResolvedValueOnce({ data: resumed });
    const observed = action === "resume" ? paused : running;
    await expect(changeTimer(client, user, { action, observed })).rejects.toThrow("another device");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(await readTimer(client, user)).toEqual(resumed);
    expect(rpc).toHaveBeenLastCalledWith("get_active_session", {});
  });

  it.each([begin, { action: "break", observed: running }, { action: "resume", observed: paused },
    { action: "stop", observed: paused }] as TimerCommand[])("does not mutate state on failed $action", async command => {
    const { client, rpc } = fixture();
    const before = structuredClone(command);
    rpc.mockResolvedValue({ error: { code: "42501", message: "Denied" } });
    await expect(changeTimer(client, user, command)).rejects.toThrow("Denied");
    expect(command).toEqual(before);
  });

  it("rejects missing or mismatched start and stop confirmations", async () => {
    const { client, rpc } = fixture();
    for (const data of [null, { ...running, team_id: "beta" }, { ...running, user_id: "other" }]) {
      rpc.mockResolvedValueOnce({ data });
      await expect(changeTimer(client, user, begin)).rejects.toThrow("confirm");
    }
    rpc.mockResolvedValueOnce({ data: "other" });
    await expect(changeTimer(client, user, { action: "stop", observed: paused })).rejects.toThrow("confirm");
  });

  it("uses the server heartbeat read only for a missing RPC and checks ownership", async () => {
    const { client, rpc } = fixture();
    const missing = { error: { code: "PGRST202" } };
    rpc.mockResolvedValueOnce(missing).mockResolvedValueOnce({ data: running });
    expect(await readTimer(client, user)).toEqual(running);
    expect(rpc).toHaveBeenLastCalledWith("heartbeat_session", { p_session_id: "00000000-0000-0000-0000-000000000000" });
    rpc.mockResolvedValueOnce(missing).mockResolvedValueOnce({ data: running });
    await expect(readTimer(client, "another")).rejects.toThrow("confirm");
    rpc.mockResolvedValueOnce(missing).mockResolvedValueOnce(missing);
    await expect(readTimer(client, user)).rejects.toThrow(TimerServiceUnavailable);
    rpc.mockResolvedValueOnce({ error: { code: "42501", message: "Denied" } });
    await expect(readTimer(client, user)).rejects.toThrow("Denied");
    expect(rpc).toHaveBeenCalledTimes(7);
  });

  it("reports both missing timer reads without logging credentials or request details", async () => {
    const { client, rpc } = fixture();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const message = "Could not find the function public.get_active_session without parameters in the schema cache";
    rpc.mockResolvedValueOnce({ error: { code: "PGRST202", message, details: "private" } })
      .mockResolvedValueOnce({ error: { code: "PGRST202", message: "Missing RPC Authorization: Bearer private" } });
    try {
      await expect(readTimer(client, user)).rejects.toThrow(TimerServiceUnavailable);
      expect(warn.mock.calls).toEqual([
        ["Timer RPC failed", "get_active_session", "PGRST202", message],
        ["Timer RPC failed", "heartbeat_session", "PGRST202", "[redacted]"],
      ]);
    } finally {
      warn.mockRestore();
    }
  });

  it("reads globally and keeps the server team across heartbeats", async () => {
    const { client, rpc } = fixture();
    rpc.mockResolvedValue({ data: running });
    expect((await readTimer(client, user))?.team_id).toBe("alpha");
    expect((await readTimer(client, user, "session"))?.team_id).toBe("alpha");
    expect(rpc.mock.calls).toEqual([["get_active_session", {}], ["heartbeat_session", { p_session_id: "session" }]]);
  });

  it("computes exact deadlines and excludes fractional breaks from whole focus seconds", () => {
    expect(timerDeadline(timerState(null))).toBe(Infinity);
    expect(timerDeadline(timerState(paused))).toBe(start + 7260000);
    expect(timerDeadline(timerState(resumed))).toBe(start + 21630500);
    expect(computeTimerSnapshot(timerState(paused), start + 9000000).breakSeconds).toBe(7200);
    expect(computeTimerSnapshot(timerState(resumed), start + 91000).focusSeconds).toBe(60);
  });

  it("uses the server expiry result instead of manufacturing a stop", async () => {
    const { client, rpc } = fixture();
    rpc.mockResolvedValue({ data: null });
    expect(await changeTimer(client, user, { action: "resume", observed: paused })).toBeNull();
    expect(timerState(await readTimer(client, user)).status).toBe("idle");
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("reads the saved summary by session, owner and original team", async () => {
    const query = {
      from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: { subject: "Math", focus_seconds: 60, break_count: 1, break_seconds: 30 } }),
    };
    const result = await savedSummary(query as unknown as Parameters<typeof savedSummary>[0], paused);
    expect(query.from).toHaveBeenCalledWith("study_sessions");
    expect(query.eq.mock.calls).toEqual([["id", "session"], ["user_id", user], ["team_id", "alpha"]]);
    expect(result).toEqual({ subject: "Math", focusSeconds: 60, breakSeconds: 30, breakCount: 1 });
  });
});
