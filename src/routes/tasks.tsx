import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { MemberBadge } from "@/components/member-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import { useTaskComments, useTasks } from "@/hooks/use-tasks";
import { useTeam } from "@/hooks/use-team";
import { useTeamProfiles } from "@/hooks/use-team-profiles";
import { groupTasksByProject, splitParentsAndSubtasks } from "@/lib/tasks-depth";

export const Route = createFileRoute("/tasks")({
  component: TasksPage,
});

function TasksPage() {
  const { user } = useAuth();
  const { team, members, isAdmin } = useTeam(user?.id, user?.email);
  const { getMember } = useTeamProfiles(team?.id, user?.id);
  const {
    tasks,
    completedTasks,
    projects,
    assigneesByTask,
    showCompleted,
    hasMoreCompleted,
    isFetchingCompleted,
    loadCompleted,
    createTask,
    updateTask,
    deleteTask,
    setTaskAssignees,
    createProject,
    renameProject,
  } = useTasks(team?.id, user?.id);

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [scope, setScope] = useState<"personal" | "team">("team");
  const [priority, setPriority] = useState<"low" | "medium" | "high">("medium");
  const [notes, setNotes] = useState("");
  const [projectId, setProjectId] = useState<string>("");
  const [newAssignees, setNewAssignees] = useState<string[]>([]);

  const [newProjectName, setNewProjectName] = useState("");
  const [renamingProjectId, setRenamingProjectId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");

  const [subtaskDrafts, setSubtaskDrafts] = useState<Record<string, string>>({});
  const [assignTaskId, setAssignTaskId] = useState<string | null>(null);
  const [assignDraft, setAssignDraft] = useState<string[]>([]);
  const [commentTask, setCommentTask] = useState<{ id: string; title: string } | null>(null);
  const [commentBody, setCommentBody] = useState("");

  const { comments, hasOlder, isFetchingOlder, loadOlder, addComment } = useTaskComments(
    commentTask?.id,
    team?.id,
    user?.id
  );

  const { parents, subtasksByParent, progressByParent } = useMemo(
    () => splitParentsAndSubtasks(tasks),
    [tasks]
  );

  const teamParents = useMemo(() => parents.filter((t) => t.scope === "team"), [parents]);
  const personalParents = useMemo(() => parents.filter((t) => t.scope === "personal"), [parents]);
  const projectGroups = useMemo(
    () => groupTasksByProject(teamParents, projects),
    [teamParents, projects]
  );

  if (!user || !team) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-border bg-card p-5">
        <p className="text-sm text-muted-foreground">Sign in and join a team to manage tasks.</p>
        <Button asChild className="mt-3">
          <Link to={!user ? "/auth" : "/onboarding"}>{!user ? "Sign in" : "Onboarding"}</Link>
        </Button>
      </div>
    );
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await createTask({
        title,
        scope,
        priority,
        notes,
        projectId: scope === "team" && projectId ? projectId : null,
        assigneeIds: scope === "team" ? newAssignees : [],
      });
      toast.success("Task created");
      setTitle("");
      setNotes("");
      setProjectId("");
      setNewAssignees([]);
      setOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create task");
    }
  }

  function toggleId(list: string[], id: string, setList: (next: string[]) => void) {
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  }

  function renderTaskCard(t: (typeof parents)[number], idx: number, list: typeof parents) {
    const subs = subtasksByParent.get(t.id) ?? [];
    const prog = progressByParent.get(t.id);
    const assignees = assigneesByTask.get(t.id) ?? [];
    const draft = subtaskDrafts[t.id] ?? "";

    return (
      <div key={t.id} className="space-y-3 rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2 font-medium">
              <span className="break-words">{t.title}</span>
              <Badge variant="outline">{t.scope}</Badge>
              <Badge variant="secondary">{t.priority}</Badge>
              {prog && (
                <Badge variant="outline">
                  {prog.done}/{prog.total}
                </Badge>
              )}
            </div>
            {t.notes && <p className="text-xs text-muted-foreground">{t.notes}</p>}
            {t.scope === "team" && (
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-muted-foreground">
                {assignees.length > 0 ? (
                  assignees.map((uid) => <MemberBadge key={uid} member={getMember(uid)} />)
                ) : (
                  <MemberBadge member={getMember(t.creator_id)} />
                )}
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {idx > 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  void updateTask({ id: t.id, position: list[idx - 1].position - 1 })
                }
              >
                Up
              </Button>
            )}
            {t.scope === "team" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setAssignTaskId(t.id);
                  setAssignDraft(assignees);
                }}
              >
                Assign
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => setCommentTask({ id: t.id, title: t.title })}
            >
              Comments
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void updateTask({
                  id: t.id,
                  status: t.status === "done" ? "todo" : "done",
                  progress: t.status === "done" ? 0 : 100,
                })
                  .then(() => toast.success("Status updated"))
                  .catch((e) => toast.error(e.message))
              }
            >
              {t.status === "done" ? "Reopen" : "Complete"}
            </Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={() =>
                void deleteTask(t.id)
                  .then(() => toast.success("Task deleted"))
                  .catch((e) => toast.error(e.message))
              }
            >
              Delete
            </Button>
          </div>
        </div>

        {subs.length > 0 && (
          <div className="space-y-1.5 border-l-2 border-border pl-3">
            {subs.map((sub) => (
              <div key={sub.id} className="flex items-center justify-between gap-2 text-sm">
                <label className="flex min-w-0 items-center gap-2">
                  <Checkbox
                    checked={sub.status === "done"}
                    onCheckedChange={(checked) =>
                      void updateTask({
                        id: sub.id,
                        status: checked ? "done" : "todo",
                        progress: checked ? 100 : 0,
                      }).catch((e) => toast.error(e.message))
                    }
                  />
                  <span className={sub.status === "done" ? "truncate line-through opacity-70" : "truncate"}>
                    {sub.title}
                  </span>
                </label>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void deleteTask(sub.id).catch((e) => toast.error(e.message))}
                >
                  Remove
                </Button>
              </div>
            ))}
          </div>
        )}

        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.trim()) return;
            void createTask({
              title: draft,
              scope: t.scope,
              priority: t.priority,
              projectId: t.project_id,
              parentId: t.id,
            })
              .then(() => setSubtaskDrafts((prev) => ({ ...prev, [t.id]: "" })))
              .catch((err) => toast.error(err.message));
          }}
        >
          <Input
            placeholder="Add subtask…"
            value={draft}
            onChange={(e) => setSubtaskDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))}
          />
          <Button type="submit" size="sm" variant="outline">
            Add
          </Button>
        </form>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Tasks ({parents.length})</h1>
        <Button onClick={() => setOpen(true)}>New task</Button>
      </div>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!newProjectName.trim()) return;
          void createProject(newProjectName)
            .then(() => {
              setNewProjectName("");
              toast.success("Project created");
            })
            .catch((err) => toast.error(err.message));
        }}
      >
        <Input
          placeholder="New project name…"
          value={newProjectName}
          onChange={(e) => setNewProjectName(e.target.value)}
        />
        <Button type="submit" variant="outline">
          Add project
        </Button>
      </form>

      {parents.length === 0 ? (
        <p className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
          No tasks yet.
        </p>
      ) : (
        <div className="space-y-5">
          {projectGroups.map(({ project, tasks: groupTasks }) => (
            <section key={project?.id ?? "none"} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {project && renamingProjectId === project.id ? (
                  <form
                    className="flex flex-1 gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!renameText.trim()) return;
                      void renameProject({ id: project.id, name: renameText })
                        .then(() => {
                          setRenamingProjectId(null);
                          toast.success("Project renamed");
                        })
                        .catch((err) => toast.error(err.message));
                    }}
                  >
                    <Input
                      value={renameText}
                      onChange={(e) => setRenameText(e.target.value)}
                      autoFocus
                    />
                    <Button type="submit" size="sm">
                      Save
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setRenamingProjectId(null)}
                    >
                      Cancel
                    </Button>
                  </form>
                ) : (
                  <>
                    <h2 className="text-sm font-semibold text-muted-foreground">
                      {project ? project.name : "No project"} ({groupTasks.length})
                    </h2>
                    {project && (project.created_by === user.id || isAdmin) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setRenamingProjectId(project.id);
                          setRenameText(project.name);
                        }}
                      >
                        Rename
                      </Button>
                    )}
                  </>
                )}
              </div>
              {groupTasks.map((t, idx) => renderTaskCard(t, idx, groupTasks))}
            </section>
          ))}

          {personalParents.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-sm font-semibold text-muted-foreground">
                Personal ({personalParents.length})
              </h2>
              {personalParents.map((t, idx) => renderTaskCard(t, idx, personalParents))}
            </section>
          )}
        </div>
      )}

      <div className="space-y-2">
        {!showCompleted ? (
          <Button variant="outline" size="sm" onClick={() => void loadCompleted()}>
            Show completed
          </Button>
        ) : (
          <>
            <h2 className="text-sm font-medium text-muted-foreground">
              Completed ({completedTasks.length})
            </h2>
            {completedTasks
              .filter((t) => !t.parent_id)
              .map((t) => (
                <div
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-4 opacity-80"
                >
                  <div>
                    <div className="flex items-center gap-2 font-medium">
                      <span className="line-through">{t.title}</span>
                      <Badge variant="outline">{t.scope}</Badge>
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void updateTask({ id: t.id, status: "todo", progress: 0 })
                          .then(() => toast.success("Status updated"))
                          .catch((e) => toast.error(e.message))
                      }
                    >
                      Reopen
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() =>
                        void deleteTask(t.id)
                          .then(() => toast.success("Task deleted"))
                          .catch((e) => toast.error(e.message))
                      }
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              ))}
            {hasMoreCompleted && (
              <Button
                variant="outline"
                size="sm"
                disabled={isFetchingCompleted}
                onClick={() => void loadCompleted()}
              >
                {isFetchingCompleted ? "Loading…" : "Load more completed"}
              </Button>
            )}
          </>
        )}
      </div>

      <ResponsiveSheet
        open={open}
        onOpenChange={setOpen}
        title="New task"
        footer={
          <Button type="submit" form="new-task-form" className="w-full">
            Create task
          </Button>
        }
      >
        <form id="new-task-form" onSubmit={handleCreate} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="t-title">Title</Label>
            <Input id="t-title" required value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="t-scope">Scope</Label>
              <select
                id="t-scope"
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                value={scope}
                onChange={(e) => setScope(e.target.value as "personal" | "team")}
              >
                <option value="team">Team</option>
                <option value="personal">Personal (private)</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="t-prio">Priority</Label>
              <select
                id="t-prio"
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                value={priority}
                onChange={(e) => setPriority(e.target.value as "low" | "medium" | "high")}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>
          </div>
          {scope === "team" && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="t-project">Project</Label>
                <select
                  id="t-project"
                  className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                >
                  <option value="">No project</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Assignees</Label>
                <div className="max-h-36 space-y-2 overflow-y-auto rounded-md border border-input p-2">
                  {members.map((m) => (
                    <label key={m.user_id} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={newAssignees.includes(m.user_id)}
                        onCheckedChange={() => toggleId(newAssignees, m.user_id, setNewAssignees)}
                      />
                      <MemberBadge member={getMember(m.user_id)} />
                    </label>
                  ))}
                </div>
              </div>
            </>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="t-notes">Notes</Label>
            <Textarea id="t-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </form>
      </ResponsiveSheet>

      <ResponsiveSheet
        open={assignTaskId !== null}
        onOpenChange={(v) => !v && setAssignTaskId(null)}
        title="Assign team members"
        footer={
          <Button
            className="w-full"
            onClick={() => {
              if (!assignTaskId) return;
              void setTaskAssignees({ taskId: assignTaskId, userIds: assignDraft })
                .then(() => {
                  setAssignTaskId(null);
                  toast.success("Assignees updated");
                })
                .catch((e) => toast.error(e.message));
            }}
          >
            Save assignees
          </Button>
        }
      >
        <div className="space-y-2">
          {members.map((m) => (
            <label key={m.user_id} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={assignDraft.includes(m.user_id)}
                onCheckedChange={() => toggleId(assignDraft, m.user_id, setAssignDraft)}
              />
              <MemberBadge member={getMember(m.user_id)} />
            </label>
          ))}
        </div>
      </ResponsiveSheet>

      <ResponsiveSheet
        open={commentTask !== null}
        onOpenChange={(v) => !v && setCommentTask(null)}
        title={commentTask ? `Comments · ${commentTask.title}` : "Comments"}
        footer={
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!commentBody.trim()) return;
              void addComment(commentBody)
                .then(() => setCommentBody(""))
                .catch((err) => toast.error(err.message));
            }}
          >
            <Input
              placeholder="Write a comment…"
              value={commentBody}
              onChange={(e) => setCommentBody(e.target.value)}
            />
            <Button type="submit">Send</Button>
          </form>
        }
      >
        <div className="space-y-3">
          {hasOlder && (
            <Button
              size="sm"
              variant="outline"
              className="w-full"
              disabled={isFetchingOlder}
              onClick={() => void loadOlder()}
            >
              {isFetchingOlder ? "Loading…" : "Load older"}
            </Button>
          )}
          {comments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No comments yet.</p>
          ) : (
            comments.map((c) => (
              <div key={c.id} className="space-y-1 rounded-lg border border-border p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <MemberBadge member={getMember(c.user_id)} />
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {new Date(c.created_at).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
                <p className="break-words text-sm">{c.body}</p>
              </div>
            ))
          )}
        </div>
      </ResponsiveSheet>
    </div>
  );
}
