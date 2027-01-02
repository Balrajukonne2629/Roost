import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActiveSession, Database } from "./database.types";
import { MAX_FOCUS_SECONDS } from "./session-lifecycle";
import { breakDeadline, INITIAL_TIMER_STATE, type TimerState } from "./timer-machine";

type Client = SupabaseClient<Database>;
export type TimerCommand =
  | { action: "start"; teamId: string; subject: string; activityId: string | null; sessionId: string }
  | { action: "break" | "resume" | "stop"; observed: ActiveSession };

// PostgreSQL returns the accumulated interval as [days] HH:MM:SS.ffffff.
export function breakMilliseconds(interval: string) {
  const parts = /^(?:(\d+) days?\s+)?(\d+):(\d\d):(\d\d(?:\.\d+)?)$/.exec(interval);
  if (!parts) throw new Error("Invalid server break duration");
  const [, days, hours, minutes, seconds] = parts;
  return Math.round(((Number(days ?? 0) * 24 + Number(hours)) * 3600 +
    Number(minutes) * 60 + Number(seconds)) * 1000);
}

export function timerState(row: ActiveSession | null | undefined): TimerState {
  if (!row) return INITIAL_TIMER_STATE;
  return {
    status: row.state === "break" ? "break" : "running",
    sessionId: row.session_id,
    subject: row.subject,
    activityId: row.activity_id,
    startedAtMs: Date.parse(row.started_at),
    accumulatedBreakSec: breakMilliseconds(row.breaks) / 1000,
    activeBreakStartMs: row.state === "break" ? Date.parse(row.state_since) : 0,
    breakCount: row.break_count,
    nextSeq: row.seq + 1,
  };
}

// A local deadline only schedules a read. The database decides whether to finish.
export function timerDeadline(state: TimerState) {
  if (state.status !== "running") return breakDeadline(state);
  return state.startedAtMs + (MAX_FOCUS_SECONDS + state.accumulatedBreakSec) * 1000;
}

function confirmed(row: ActiveSession | null, userId: string) {
  if (!row?.session_id) return null;
  if (row.user_id !== userId || !row.team_id || !Number.isInteger(row.seq) ||
      !Number.isFinite(Date.parse(row.started_at)) || !Number.isFinite(Date.parse(row.state_since))) {
    throw new Error("Could not confirm timer state");
  }
  breakMilliseconds(row.breaks);
  return row;
}

// Both authoritative reads must be missing. Never classify access, network or write failures this way.
export class TimerServiceUnavailable extends Error {
  constructor() {
    super("Live timers are unavailable. Check the server migrations and API schema cache.");
  }
}

export async function readTimer(client: Client, userId: string, heartbeatId?: string) {
  async function read(sessionId?: string) {
    const result = sessionId
      ? await client.rpc("heartbeat_session", { p_session_id: sessionId })
      : await client.rpc("get_active_session", {});
    if (result.error) {
      const { code, message } = result.error;
      const rpc = sessionId ? "heartbeat_session" : "get_active_session";
      // Only log known PostgREST diagnostics. Arbitrary server text can contain credentials.
      const signature = sessionId ? "heartbeat_session(p_session_id)" : "get_active_session without parameters";
      const expected = `Could not find the function public.${signature} in the schema cache`;
      console.warn("Timer RPC failed", rpc, /^(PGRST\d{3}|[A-Z0-9]{5})$/.test(code) ? code : "unknown",
        message === expected ? message : "[redacted]");
    }
    return result;
  }
  let { data, error } = await read(heartbeatId);
  if (error?.code === "PGRST202") {
    // 0025 reads the same authoritative row before touching presence on an ID match.
    ({ data, error } = await read(heartbeatId ? undefined : "00000000-0000-0000-0000-000000000000"));
  }
  if (error?.code === "PGRST202") {
    throw new TimerServiceUnavailable();
  }
  if (error) throw new Error(error.message || "Could not refresh the timer");
  return confirmed(data, userId);
}

export async function changeTimer(client: Client, userId: string, command: TimerCommand) {
  if (command.action === "start") {
    const { data, error } = await client.rpc("start_session", {
      p_team_id: command.teamId,
      p_subject: command.subject,
      p_activity_id: command.activityId,
      p_session_id: command.sessionId,
    });
    if (error) throw new Error(error.message || "Could not start timer");
    const row = confirmed(data, userId);
    if (!row || row.session_id !== command.sessionId || row.team_id !== command.teamId) {
      throw new Error("Could not confirm timer start");
    }
    return row;
  }

  // Keep the original sequence across retries, even if another window has refreshed the cache.
  const { session_id, seq, team_id } = command.observed;
  const args = { p_session_id: session_id, p_expected_seq: seq };
  const result = command.action === "stop"
    ? await client.rpc("stop_session", args)
    : await client.rpc(command.action === "break" ? "take_break" : "resume_session", args);
  if (result.error) {
    const { code, message } = result.error;
    if (code === "22023" || message === "No matching session") {
      throw new Error("The timer changed on another device. Check the refreshed timer before trying again.");
    }
    throw new Error(message || "Could not update timer");
  }
  if (command.action === "stop") {
    if (result.data !== session_id) throw new Error("Could not confirm timer stop");
    return null;
  }
  if (typeof result.data === "string") throw new Error("Unexpected timer response");
  const row = confirmed(result.data, userId);
  if (row && (row.session_id !== session_id || row.team_id !== team_id || row.seq !== seq + 1 ||
    row.state !== (command.action === "break" ? "break" : "studying"))) {
    throw new Error("Could not confirm timer change");
  }
  return row; // A server-expired session also returns null.
}

export async function savedSummary(client: Client, session: ActiveSession) {
  const { data, error } = await client.from("study_sessions")
    .select("subject,focus_seconds,break_seconds,break_count")
    .eq("id", session.session_id).eq("user_id", session.user_id).eq("team_id", session.team_id).single();
  if (error || !data) throw new Error("Session saved. Could not load its summary.");
  return {
    subject: data.subject,
    focusSeconds: data.focus_seconds,
    breakSeconds: data.break_seconds,
    breakCount: data.break_count,
  };
}
