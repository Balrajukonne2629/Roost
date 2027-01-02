import { Maximize2, Minimize2 } from "lucide-react";
import { formatDuration } from "@/components/timer-duration";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { LiveStatusList } from "@/components/live-status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { Textarea } from "@/components/ui/textarea";
import { useActivities } from "@/hooks/use-activities";
import { useAuth } from "@/hooks/use-auth";
import { useLiveStatus } from "@/hooks/use-live-status";
import { useSessions } from "@/hooks/use-sessions";
import { useTeamProfiles } from "@/hooks/use-team-profiles";
import { useTeamSelection } from "@/hooks/use-team";
import { useTimer, type SessionSummary } from "@/hooks/use-timer";
import { notifyUser } from "@/lib/notifications";
import { editCheckpoint } from "@/lib/checkpoint";
import { computeTimerSnapshot } from "@/lib/timer-machine";

export const Route = createFileRoute("/timer")({
  component: TimerPage,
});

function TimerPage() {
  const { user, loading: authLoading } = useAuth();
  const memberships = useTeamSelection(user?.id);
  const { teams, team, selectTeam } = memberships;
  const { getMember } = useTeamProfiles(team?.id, user?.id);
  const { activities, createOrFindActivity } = useActivities(team?.id, user?.id);
  const timer = useTimer(user?.id, team?.id);
  const { state, startTimer, breakTimer, resumeTimer, stopTimer, isPending } = timer;
  const origin = teams.find(t => t.id === timer.runningTeamId);
  const { rows: liveRows, nowMs: liveNowMs, isLoading: liveLoading, error: liveError } =
    useLiveStatus(team?.id);
  const { createManualSession } = useSessions(user?.id, team?.id);

  const [focusedSession, setFocusedSession] = useState<string | null>(null);
  const focused = focusedSession !== null && focusedSession === state.sessionId && state.status !== "idle";
  const [subject, setSubject] = useState("");
  const [checkpoint, setCheckpoint] = useState(() => editCheckpoint(30, "30"));
  const checkpointMin = checkpoint.minutes;
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [manualOpen, setManualOpen] = useState(false);

  const [mSubject, setMSubject] = useState("");
  const [mStart, setMStart] = useState("");
  const [mEnd, setMEnd] = useState("");
  const [mBreakMin, setMBreakMin] = useState("0");
  const [mNotes, setMNotes] = useState("");

  const firedCheckpointRef = useRef<string | null>(null);
  const [starting, setStarting] = useState(false);
  const startPending = useRef(false);

  useEffect(() => {
    if (state.status === "idle") return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [state.status]);

  const snapshot = computeTimerSnapshot(state, nowMs);

  // Checkpoint reminder (once per session, respects mid-session setting changes)
  useEffect(() => {
    if (!user || state.status !== "running" || !state.sessionId || checkpointMin <= 0) return;
    const key = `${state.sessionId}:${checkpointMin}`;
    if (snapshot.focusSeconds >= checkpointMin * 60 && firedCheckpointRef.current !== key) {
      firedCheckpointRef.current = key;
      void notifyUser(
        `${checkpointMin}m focus checkpoint`,
        `Keep going on ${state.subject}!`, user.id, state.sessionId
      );
    }
  }, [user, checkpointMin, snapshot.focusSeconds, state.sessionId, state.status, state.subject]);

  if (authLoading || (user && (timer.isLoading || (!timer.runningTeamId && memberships.isLoading)))) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
        Loading timer…
      </div>
    );
  }

  const hasTeam = Boolean(team || timer.cachedTeamId);
  const refreshError = timer.offline || timer.local || timer.pendingStop || timer.phoneOnly ? null : timer.error ?? memberships.error;
  const retry = () => {
    void timer.refresh();
    void memberships.refetch();
  };
  if (user && refreshError && (!timer.hasSnapshot || (!team && !timer.runningTeamId))) {
    return <div role="alert" className="mx-auto max-w-lg space-y-3">
      <p>Could not load the timer. {refreshError.message}</p>
      <Button onClick={retry}>Retry</Button>
    </div>;
  }
  if (!user || (!hasTeam && !timer.runningTeamId && !timer.pendingStop)) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-border bg-card p-5">
        <p className="text-sm text-muted-foreground">
          {!user ? "Sign in to use the focus timer." : "Join or create a team to start studying."}
        </p>
        <Button asChild className="mt-3">
          <Link to={!user ? "/auth" : "/onboarding"}>{!user ? "Sign in" : "Team onboarding"}</Link>
        </Button>
      </div>
    );
  }

  async function handleStart(e: React.FormEvent) {
    e.preventDefault();
    if (startPending.current || isPending) return;
    if (!navigator.onLine && !timer.offline && !timer.cachedTeamId && !team) return toast.error("Reconnect to select a team.");
    if (!subject.trim() || subject.trim().length > 120) return toast.error("Enter a subject of 1–120 characters.");
    startPending.current = true;
    setStarting(true);
    try {
      const act = timer.phoneOnly || timer.offline || !navigator.onLine
        ? { name: subject.trim(), id: null }
        : await createOrFindActivity(subject);
      await startTimer({ subject: act.name, activityId: act.id });
      setSubject("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not start timer");
    } finally {
      startPending.current = false;
      setStarting(false);
    }
  }

  async function handleStop() {
    try {
      const res = await stopTimer();
      if (res) setSummary(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not stop timer");
    }
  }

  async function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      const act = await createOrFindActivity(mSubject);
      await createManualSession({
        subject: act.name,
        activityId: act.id,
        startedAt: mStart,
        endedAt: mEnd,
        breakMinutes: Number(mBreakMin) || 0,
        notes: mNotes,
      });
      toast.success("Manual session logged");
      setManualOpen(false);
      setMSubject("");
      setMNotes("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Invalid manual session");
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4" data-focus-mode={focused || undefined}
      onKeyDown={e => { if (e.key === "Escape" && !manualOpen && !summary) setFocusedSession(null); }}>
      <section className={focused ? "space-y-6 text-center" : "space-y-4 rounded-2xl border bg-card p-4 sm:p-6"}>
        {state.status !== "idle" && (
          <Button variant="ghost" size="sm" className="ml-auto flex" aria-pressed={focused} onClick={() => setFocusedSession(focused ? null : state.sessionId)}>
            {focused ? <Minimize2 /> : <Maximize2 />}
            {focused ? "Exit focus mode" : "Focus mode"}
          </Button>
        )}
        {timer.phoneOnly && (
          <div role="status" className="rounded-xl border bg-muted p-3 text-sm">
            <p className="font-semibold">Phone timer available</p>
            <p>Live sync is unavailable. Only start if no other device is timing. After you stop, Roost will try to save this session to history.</p>
            <button type="button" className="mt-2 font-semibold text-primary underline" onClick={retry}>Retry live timer</button>
          </div>
        )}
        {(timer.conflict || timer.pendingStop || timer.pendingStart || timer.local || timer.offline) && (
          <p role="status" className="text-sm text-muted-foreground">
            {timer.conflict ? "Could not sync the timer. Your pending change is still on this phone."
              : timer.pendingStop ? "Stopped on this phone. Waiting to sync."
              : timer.pendingStart ? "Starting session…"
              : timer.local ? "Timing on this phone. History sync starts after you stop."
              : "Offline. New sessions run on this phone only."}
          </p>
        )}
        {refreshError && (
          <div role="alert" className="text-sm text-destructive">
            Could not refresh. Showing the last confirmed state.{" "}
            <button type="button" className="underline" onClick={retry}>Retry</button>
          </div>
        )}
        {!focused && teams.length > 1 && (
          <label className="flex items-center gap-2 text-sm">
            Team
            <select
              className="min-w-0 flex-1 rounded-md border bg-background p-2"
              value={team?.id}
              disabled={starting || isPending}
              onChange={e => { selectTeam(e.target.value); setSubject(""); }}
            >
              {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
        )}
        <div className={focused ? "text-center" : "flex items-center justify-between gap-2"}>
          <div className="min-w-0">
            <h1 className="page-heading">
              {state.status === "idle" ? "Ready to focus" : state.subject}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground wrap-anywhere">
              <Badge variant="secondary">{state.status === "break" ? "On break" : state.status === "running" ? "Focusing" : "Ready"}</Badge>
              {timer.runningTeamId && <span> · Started in {origin?.name ?? timer.runningTeamId}</span>}
            </p>
          </div>
          {!focused && <Button variant="outline" size="sm" disabled={!team} onClick={() => setManualOpen(true)}>
            Log manual
          </Button>}
        </div>

        <div className="py-4 text-center">
          <div className="font-sans text-[clamp(2.5rem,14vw,5rem)] leading-tight font-semibold tracking-tight tabular-nums">
            {formatDuration(snapshot.focusSeconds)}
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Break: {formatDuration(snapshot.breakSeconds)} · Breaks: {state.breakCount}
          </p>
        </div>

        {state.status === "idle" ? (
          <form onSubmit={handleStart} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="timer-subj">Subject / Activity</Label>
              <Input
                id="timer-subj"
                required
                placeholder="e.g. DBMS"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              />
            </div>
            {activities.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {activities.slice(0, 8).map((a) => (
                  <Button
                    key={a.id}
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setSubject(a.name)}
                  >
                    {a.name}
                  </Button>
                ))}
              </div>
            )}
            <Button type="submit" className="w-full" disabled={starting || isPending || !hasTeam || timer.pendingStop || timer.pendingStart}>
              {timer.pendingStart || starting ? "Starting…" : timer.phoneOnly ? "Start on this phone" : timer.offline ? "Start offline" : "Start focus"}
            </Button>
          </form>
        ) : (
          <div className="mx-auto flex max-w-md flex-wrap justify-center gap-2">
            {state.status === "running" ? (
              <Button
                variant="default"
                className="h-12 flex-1 rounded-xl"
                disabled={isPending}
                onClick={() => void breakTimer().then(res => res && setSummary(res)).catch((e) => toast.error(e.message))}
              >
                Take a break
              </Button>
            ) : (
              <Button
                variant="default"
                className="h-12 flex-1 rounded-xl"
                disabled={isPending}
                onClick={() => void resumeTimer().then(res => res && setSummary(res)).catch((e) => toast.error(e.message))}
              >
                Resume
              </Button>
            )}
            <Button
              variant="outline"
              className="h-12 flex-1 rounded-xl"
              disabled={isPending}
              onClick={handleStop}
            >
              Stop & save
            </Button>
          </div>
        )}

        <div hidden={focused} className="border-t border-border pt-3 text-sm">
          <div className="grid max-w-sm grid-cols-4 items-center gap-1.5 min-[360px]:grid-cols-[repeat(4,minmax(48px,1fr))_72px]">
            <div className="col-span-4 text-muted-foreground">Checkpoint:</div>
            <Label htmlFor="checkpoint" className="min-[360px]:col-start-5 min-[360px]:row-start-1 min-[360px]:text-center">
              Custom
            </Label>
            {[15, 30, 45, 60].map((m) => (
              <Button
                key={m}
                type="button"
                size="sm"
                className="order-first row-start-2 h-12 min-w-12 px-0"
                aria-pressed={checkpointMin === m}
                variant={checkpointMin === m ? "default" : "outline"}
                onClick={() => setCheckpoint(editCheckpoint(m, String(m)))}
              >
                {m}m
              </Button>
            ))}
            <Input
              id="checkpoint"
              type="number"
              min={1}
              max={360}
              aria-label="Custom checkpoint minutes"
              aria-invalid={checkpoint.invalid}
              aria-describedby={checkpoint.invalid ? "checkpoint-error" : undefined}
              className="col-span-3 h-12 min-w-12 px-1 text-center min-[360px]:col-span-1"
              value={checkpoint.draft}
              onChange={(e) => setCheckpoint(editCheckpoint(checkpointMin, e.target.value))}
              onBlur={() => setCheckpoint(editCheckpoint(checkpointMin, checkpoint.draft, true))}
              onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
            />
          </div>
          {checkpoint.invalid && (
            <p id="checkpoint-error" role="alert" className="mt-2 text-destructive">
              Enter a whole number from 1 to 360 minutes. The checkpoint is still {checkpointMin}m.
            </p>
          )}
        </div>
      </section>

      <section hidden={focused} className="space-y-2 rounded-2xl border border-border bg-card p-4">
        <h2 className="text-lg font-semibold">Team presence</h2>
        <LiveStatusList
          rows={liveRows}
          getMember={getMember}
          currentUserId={user.id}
          nowMs={liveNowMs}
          isLoading={liveLoading}
          error={liveError}
          activeOnly
        />
      </section>

      <ResponsiveSheet
        open={summary !== null}
        onOpenChange={(open) => !open && setSummary(null)}
        title="Session saved"
        description={summary?.subject}
        footer={
          <Button className="w-full" onClick={() => setSummary(null)}>
            Done
          </Button>
        }
      >
        {summary && (
          <dl className="grid grid-cols-3 gap-3 text-center text-sm">
            <div className="rounded-lg bg-muted p-3">
              <dt className="text-muted-foreground">Focus</dt>
              <dd className="mt-1 font-semibold">{formatDuration(summary.focusSeconds)}</dd>
            </div>
            <div className="rounded-lg bg-muted p-3">
              <dt className="text-muted-foreground">Break</dt>
              <dd className="mt-1 font-semibold">{formatDuration(summary.breakSeconds)}</dd>
            </div>
            <div className="rounded-lg bg-muted p-3">
              <dt className="text-muted-foreground">Breaks</dt>
              <dd className="mt-1 font-semibold">{summary.breakCount}</dd>
            </div>
          </dl>
        )}
      </ResponsiveSheet>

      <ResponsiveSheet
        open={manualOpen}
        onOpenChange={setManualOpen}
        title="Log manual session"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setManualOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="manual-session-form">
              Save
            </Button>
          </div>
        }
      >
        <form id="manual-session-form" onSubmit={handleManualSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="m-subj">Subject</Label>
            <Input id="m-subj" required value={mSubject} onChange={(e) => setMSubject(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="m-start">Start</Label>
            <Input
              id="m-start"
              type="datetime-local"
              required
              value={mStart}
              onChange={(e) => setMStart(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="m-end">End</Label>
            <Input
              id="m-end"
              type="datetime-local"
              required
              value={mEnd}
              onChange={(e) => setMEnd(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="m-brk">Break (minutes)</Label>
            <Input
              id="m-brk"
              type="number"
              min="0"
              value={mBreakMin}
              onChange={(e) => setMBreakMin(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="m-notes">Private notes</Label>
            <Textarea id="m-notes" value={mNotes} onChange={(e) => setMNotes(e.target.value)} />
          </div>
        </form>
      </ResponsiveSheet>
    </div>
  );
}
