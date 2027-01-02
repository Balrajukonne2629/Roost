import { createFileRoute, Link } from "@tanstack/react-router";
import { formatFocusMinutes } from "@/components/timer-duration";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useActivities } from "@/hooks/use-activities";
import { useAuth } from "@/hooks/use-auth";
import { useGoals } from "@/hooks/use-goals";
import { useProfile } from "@/hooks/use-profile";
import { useSessions, useSessionMetrics } from "@/hooks/use-sessions";
import { useTeam } from "@/hooks/use-team";
import { goalWeek } from "@/lib/date-key";
import { computeGoalProgressHours } from "@/lib/goal-progress";

export const Route = createFileRoute("/sessions")({
  component: SessionsPage,
});

function SessionsPage() {
  const { user } = useAuth();
  const { team, isAdmin } = useTeam(user?.id, user?.email);
  const { profile } = useProfile(user?.id);
  const { sessions: metrics, error: metricsError } = useSessionMetrics(user?.id);
  const { sessions, updateSession, deleteSession, hasMore, isFetchingMore, loadMore } = useSessions(user?.id, team?.id);
  const { activities, renameActivity } = useActivities(team?.id, user?.id);
  const { goals, teamGoal, createGoal, toggleArchiveGoal, setTeamGoal } = useGoals(
    user?.id,
    team?.id
  );

  const [editingId, setEditingId] = useState<string | null>(null);
  const [eSubject, setESubject] = useState("");
  const [eStart, setEStart] = useState("");
  const [eEnd, setEEnd] = useState("");
  const [eBreakSec, setEBreakSec] = useState(0);
  const [eNotes, setENotes] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const [gHours, setGHours] = useState("10");
  const [startChoice, setGStart] = useState<string>();
  const [endChoice, setGEnd] = useState<string>();
  const [teamTarget, setTeamTarget] = useState("");

  if (!user) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-border bg-card p-5">
        <p className="text-sm text-muted-foreground">Sign in to view your sessions and goals.</p>
        <Button asChild className="mt-3">
          <Link to="/auth">Sign in</Link>
        </Button>
      </div>
    );
  }

  const timeZone = profile?.timezone || "UTC";
  const week = goalWeek(new Date(), timeZone);
  const gStart = startChoice ?? week.start;
  const gEnd = endChoice ?? week.end;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="page-heading">Sessions & Goals</h1>
      <Tabs defaultValue="sessions">
        <TabsList>
          <TabsTrigger value="sessions">Sessions ({sessions.length})</TabsTrigger>
          <TabsTrigger value="activities">Activities ({activities.length})</TabsTrigger>
          <TabsTrigger value="goals">Goals ({goals.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="sessions" className="space-y-3">
          {sessions.length === 0 ? (
            <p className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
              No study sessions logged yet.
            </p>
          ) : (
            sessions.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4"
              >
                <div>
                  <div className="font-medium">{s.subject}</div>
                  <div className="text-xs text-muted-foreground">
                    {formatFocusMinutes(s.focus_seconds)} focus · {new Date(s.started_at).toLocaleString()}
                    {s.edited_at ? " · edited" : ""}
                  </div>
                  {s.notes && <p className="mt-1 text-xs text-muted-foreground">{s.notes}</p>}
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingId(s.id);
                      setESubject(s.subject);
                      setEStart(s.started_at.slice(0, 16));
                      setEEnd(s.ended_at.slice(0, 16));
                      setEBreakSec(s.break_seconds);
                      setENotes(s.notes ?? "");
                    }}
                  >
                    Edit
                  </Button>
                  <Button size="sm" variant="destructive" onClick={() => setDeleteId(s.id)}>
                    Delete
                  </Button>
                </div>
              </div>
            ))
          )}
          {hasMore && (
            <Button variant="outline" disabled={isFetchingMore} onClick={() => void loadMore()}>
              Load more sessions
            </Button>
          )}
        </TabsContent>

        <TabsContent value="activities" className="space-y-3">
          {activities.map((a) => (
            <div
              key={a.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card p-4 text-sm"
            >
              <span className="font-medium">{a.name}</span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const next = window.prompt("Rename activity", a.name);
                  if (!next) return;
                  void renameActivity({ id: a.id, rawName: next })
                    .then(() => toast.success("Activity renamed"))
                    .catch((err) => toast.error(err.message));
                }}
              >
                Rename
              </Button>
            </div>
          ))}
        </TabsContent>

        <TabsContent value="goals" className="space-y-4">
          {teamGoal && (
            <div className="rounded-xl border border-border bg-card p-4 text-sm">
              Team weekly goal: <strong>{teamGoal.weekly_target_hours}h</strong>
            </div>
          )}

          {isAdmin && (
            <form
              className="flex gap-2 rounded-xl border border-border bg-card p-4"
              onSubmit={(e) => {
                e.preventDefault();
                void setTeamGoal(Number(teamTarget))
                  .then(() => {
                    toast.success("Team weekly goal saved");
                    setTeamTarget("");
                  })
                  .catch((err) => toast.error(err.message));
              }}
            >
              <Input
                type="number"
                min="1"
                step="0.5"
                required
                placeholder="Team weekly hours"
                value={teamTarget}
                onChange={(e) => setTeamTarget(e.target.value)}
              />
              <Button type="submit">Set team goal</Button>
            </form>
          )}

          <form
            className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              void createGoal({
                kind: "weekly_hours",
                activityId: null,
                targetHours: Number(gHours),
                startsOn: gStart,
                endsOn: gEnd,
              })
                .then(() => toast.success("Personal goal created"))
                .catch((err) => toast.error(err.message));
            }}
          >
            <Input
              type="number"
              min="1"
              step="0.5"
              value={gHours}
              onChange={(e) => setGHours(e.target.value)}
              aria-label="Target hours"
            />
            <Input type="date" value={gStart} onChange={(e) => setGStart(e.target.value)} />
            <Input type="date" value={gEnd} onChange={(e) => setGEnd(e.target.value)} />
            <Button type="submit">Add goal</Button>
          </form>

          {metricsError && <p role="alert">{metricsError.message}</p>}
          {goals.map((g) => {
            const prog = computeGoalProgressHours(g, metrics, timeZone);
            return (
              <div key={g.id} className="space-y-2 rounded-xl border border-border bg-card p-4 text-sm">
                <div className="flex items-center justify-between">
                  <span>
                    {g.starts_on} → {g.ends_on} ({prog.loggedHours}/{prog.targetHours}h)
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void toggleArchiveGoal({ id: g.id, archive: !g.archived_at }).then(() =>
                        toast.success(g.archived_at ? "Restored" : "Archived")
                      )
                    }
                  >
                    {g.archived_at ? "Restore" : "Archive"}
                  </Button>
                </div>
                <Progress value={prog.percent} />
              </div>
            );
          })}
        </TabsContent>
      </Tabs>

      <ResponsiveSheet
        open={editingId !== null}
        onOpenChange={(open) => !open && setEditingId(null)}
        title="Edit session"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditingId(null)}>
              Cancel
            </Button>
            <Button type="submit" form="edit-session-form">
              Save changes
            </Button>
          </div>
        }
      >
        <form
          id="edit-session-form"
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!editingId) return;
            void updateSession({
              id: editingId,
              subject: eSubject,
              startedAt: eStart,
              endedAt: eEnd,
              breakSeconds: eBreakSec,
              notes: eNotes,
            })
              .then(() => {
                toast.success("Session updated");
                setEditingId(null);
              })
              .catch((err) => toast.error(err.message));
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="es-subj">Subject</Label>
            <Input id="es-subj" value={eSubject} onChange={(e) => setESubject(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="es-start">Start</Label>
            <Input id="es-start" type="datetime-local" value={eStart} onChange={(e) => setEStart(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="es-end">End</Label>
            <Input id="es-end" type="datetime-local" value={eEnd} onChange={(e) => setEEnd(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="es-notes">Private notes</Label>
            <Textarea id="es-notes" value={eNotes} onChange={(e) => setENotes(e.target.value)} />
          </div>
        </form>
      </ResponsiveSheet>

      <ResponsiveSheet
        open={deleteId !== null}
        onOpenChange={(open) => !open && setDeleteId(null)}
        title="Delete session?"
        description="This permanently removes the study session."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleteId(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (!deleteId) return;
                void deleteSession(deleteId)
                  .then(() => {
                    toast.success("Session deleted");
                    setDeleteId(null);
                  })
                  .catch((err) => toast.error(err.message));
              }}
            >
              Delete
            </Button>
          </div>
        }
      >
        <p className="text-sm text-muted-foreground">Only the session owner can delete this record.</p>
      </ResponsiveSheet>
    </div>
  );
}
