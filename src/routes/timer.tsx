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
import { useTeam } from "@/hooks/use-team";
import { useTeamProfiles } from "@/hooks/use-team-profiles";
import { useTimer, type SessionSummary } from "@/hooks/use-timer";
import { notifyUser } from "@/lib/notifications";
import { computeTimerSnapshot } from "@/lib/timer-machine";

export const Route = createFileRoute("/timer")({
  component: TimerPage,
});

function formatDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function TimerPage() {
  const { user, loading: authLoading } = useAuth();
  const { team, isLoading: teamLoading } = useTeam(user?.id, user?.email);
  const { getMember } = useTeamProfiles(team?.id, user?.id);
  const { activities, createOrFindActivity } = useActivities(team?.id, user?.id);
  const { state, startTimer, breakTimer, resumeTimer, stopTimer, isStopping } =
    useTimer(user?.id, team?.id);
  const { rows: liveRows, nowMs: liveNowMs, isLoading: liveLoading, error: liveError } =
    useLiveStatus(team?.id);
  const { createManualSession } = useSessions(user?.id, team?.id);

  const [subject, setSubject] = useState("");
  const [checkpointMin, setCheckpointMin] = useState(30);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [manualOpen, setManualOpen] = useState(false);

  const [mSubject, setMSubject] = useState("");
  const [mStart, setMStart] = useState("");
  const [mEnd, setMEnd] = useState("");
  const [mBreakMin, setMBreakMin] = useState("0");
  const [mNotes, setMNotes] = useState("");

  const firedCheckpointRef = useRef<string | null>(null);
  const autoStoppingRef = useRef<string | null>(null);

  useEffect(() => {
    if (state.status === "idle") return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [state.status]);

  const snapshot = computeTimerSnapshot(state, nowMs);

  // Checkpoint reminder (once per session, respects mid-session setting changes)
  useEffect(() => {
    if (state.status !== "running" || !state.sessionId || checkpointMin <= 0) return;
    const key = `${state.sessionId}:${checkpointMin}`;
    if (snapshot.focusSeconds >= checkpointMin * 60 && firedCheckpointRef.current !== key) {
      firedCheckpointRef.current = key;
      void notifyUser(
        `${checkpointMin}m focus checkpoint`,
        `Keep going on ${state.subject}!`
      );
    }
  }, [checkpointMin, snapshot.focusSeconds, state.sessionId, state.status, state.subject]);

  // Auto-stop at 6 hours (R-TIMER-07)
  useEffect(() => {
    if (
      state.status === "idle" ||
      !state.sessionId ||
      !snapshot.reachedCap ||
      autoStoppingRef.current === state.sessionId
    ) {
      return;
    }
    autoStoppingRef.current = state.sessionId;
    void stopTimer()
      .then((res) => {
        if (!res) return;
        setSummary(res);
        return notifyUser(
          "Session auto-stopped at 6 hours",
          `${res.subject} was saved at the 6-hour limit.`
        );
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : "Auto-stop failed"));
  }, [snapshot.reachedCap, state.sessionId, state.status, stopTimer]);

  if (authLoading || (user && teamLoading)) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
        Loading timer…
      </div>
    );
  }

  if (!user || !team) {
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
    try {
      const act = await createOrFindActivity(subject);
      await startTimer({ subject: act.name, activityId: act.id });
      setSubject("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not start timer");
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
    <div className="mx-auto max-w-2xl space-y-6">
      <section className="space-y-4 rounded-xl border border-border bg-card p-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold">
              {state.status === "idle" ? "Ready to focus" : state.subject}
            </h1>
            <p className="text-xs text-muted-foreground">
              State: <Badge variant="secondary">{state.status === "break" ? "On break" : state.status}</Badge>
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => setManualOpen(true)}>
            Log manual
          </Button>
        </div>

        <div className="py-4 text-center">
          <div className="font-mono text-5xl font-semibold tracking-tight">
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
            <Button type="submit" className="w-full">
              Start focus
            </Button>
          </form>
        ) : (
          <div className="flex flex-wrap gap-2">
            {state.status === "running" ? (
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => void breakTimer().catch((e) => toast.error(e.message))}
              >
                Take a break
              </Button>
            ) : (
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => void resumeTimer().catch((e) => toast.error(e.message))}
              >
                Resume
              </Button>
            )}
            <Button
              variant="destructive"
              className="flex-1"
              disabled={isStopping}
              onClick={handleStop}
            >
              Stop & save
            </Button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-sm">
          <span className="text-muted-foreground">Checkpoint:</span>
          {[15, 30, 45, 60].map((m) => (
            <Button
              key={m}
              type="button"
              size="sm"
              variant={checkpointMin === m ? "default" : "outline"}
              onClick={() => setCheckpointMin(m)}
            >
              {m}m
            </Button>
          ))}
          <Input
            type="number"
            min={1}
            max={360}
            aria-label="Custom checkpoint minutes"
            className="w-20"
            value={checkpointMin}
            onChange={(e) => setCheckpointMin(Math.max(1, Number(e.target.value) || 1))}
          />
        </div>
      </section>

      <section className="space-y-2 rounded-xl border border-border bg-card p-5">
        <h2 className="text-base font-semibold">Team presence</h2>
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
