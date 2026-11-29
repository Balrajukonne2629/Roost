import { createFileRoute, Link, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  CheckSquare, Plus, User, Users, Search, Trash2, Pencil,
  MessageSquare, ChevronDown, ChevronRight, GripVertical, X, Play,
  FolderKanban, CalendarDays
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { Progress } from "@/components/ui/progress";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { useTodos, type Todo, type TodoPriority, type TodoScope, type TodoStatus } from "@/lib/todos";
import { useProjects } from "@/lib/projects";
import { openQuickAdd } from "@/lib/hive-store";
import { useLiveSessions } from "@/lib/live-sessions";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";

interface WorkSearch {
  tab?: "tasks" | "projects";
  [key: string]: unknown;
}

export const Route = createFileRoute("/work")({
  validateSearch: (search: Record<string, unknown>): WorkSearch => {
    return {
      ...search,
      tab: search.tab === "projects" ? "projects" : "tasks",
    };
  },
  head: () => ({ meta: [{ title: "Work Hub · Roost" }] }),
  component: WorkPage,
});

function WorkPage() {
  const search = useSearch({ from: "/work" });
  const [activeTab, setActiveTab] = useState<"tasks" | "projects">(() => (search.tab === "projects" ? "projects" : "tasks"));

  return (
    <div className="p-3 sm:p-4 lg:p-6 max-w-[1400px] space-y-4">
      {/* Hub Header with Primary Navigation Tabs */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">Workspace</div>
          <h1 className="text-xl font-bold tracking-tight mt-0.5">Work Hub</h1>
        </div>

        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "tasks" | "projects")}>
          <TabsList className="h-8">
            <TabsTrigger value="tasks" className="text-[12px] gap-1.5">
              <CheckSquare className="w-3.5 h-3.5" /> Tasks
            </TabsTrigger>
            <TabsTrigger value="projects" className="text-[12px] gap-1.5">
              <FolderKanban className="w-3.5 h-3.5" /> Projects
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </header>

      {activeTab === "tasks" ? <TasksSection /> : <ProjectsSection />}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Tasks Section
// ─────────────────────────────────────────────────────────────────────────────

type StatusFilter = "all" | TodoStatus;
type PriorityFilter = "all" | TodoPriority;

function TasksSection() {
  const { personal, group, reorder } = useTodos();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>("all");
  const [editing, setEditing] = useState<{ scope: TodoScope; todo?: Todo } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Todo | null>(null);

  const filter = (list: Todo[]) =>
    list.filter((t) => {
      if (query && !`${t.title} ${t.notes ?? ""}`.toLowerCase().includes(query.toLowerCase())) return false;
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (priorityFilter !== "all" && t.priority !== priorityFilter) return false;
      return true;
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 items-center justify-between">
        <div className="flex flex-wrap gap-2 items-center flex-1">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tasks…"
              className="h-8 pl-8 text-[12.5px]"
            />
          </div>
          <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as StatusFilter)}>
            <SelectTrigger className="h-8 w-[130px] text-[12px]"><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="todo">To do</SelectItem>
              <SelectItem value="in_progress">In progress</SelectItem>
              <SelectItem value="done">Done</SelectItem>
            </SelectContent>
          </Select>
          <Select value={priorityFilter} onValueChange={(v) => setPriorityFilter(v as PriorityFilter)}>
            <SelectTrigger className="h-8 w-[130px] text-[12px]"><SelectValue placeholder="Priority" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All priority</SelectItem>
              <SelectItem value="high">High</SelectItem>
              <SelectItem value="medium">Medium</SelectItem>
              <SelectItem value="low">Low</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Button size="sm" onClick={() => setEditing({ scope: "personal" })} className="h-8 gap-1.5 text-[12.5px] shrink-0">
          <Plus className="w-3.5 h-3.5" /> <span>New task</span>
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <TaskColumn
          title="Personal"
          icon={User}
          scope="personal"
          items={filter(personal)}
          onNew={() => setEditing({ scope: "personal" })}
          onEdit={(t) => setEditing({ scope: "personal", todo: t })}
          onDelete={(t) => setDeleteTarget(t)}
          onReorder={(ids) => reorder("personal", ids)}
        />
        <TaskColumn
          title="Group"
          icon={Users}
          scope="group"
          items={filter(group)}
          onNew={() => setEditing({ scope: "group" })}
          onEdit={(t) => setEditing({ scope: "group", todo: t })}
          onDelete={(t) => setDeleteTarget(t)}
          onReorder={(ids) => reorder("group", ids)}
        />
      </div>

      {editing && (
        <TaskEditor
          scope={editing.scope}
          todo={editing.todo}
          onClose={() => setEditing(null)}
        />
      )}

      <DeleteConfirm target={deleteTarget} onClose={() => setDeleteTarget(null)} />
    </div>
  );
}

function DeleteConfirm({ target, onClose }: { target: Todo | null; onClose: () => void }) {
  const { remove } = useTodos();
  return (
    <AlertDialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this task?</AlertDialogTitle>
          <AlertDialogDescription>
            Are you sure you want to delete this task? This action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={async () => {
              if (target) {
                await remove(target.id);
                toast.success("Task deleted");
              }
              onClose();
            }}
          >
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function TaskColumn({
  title,
  icon: Icon,
  scope,
  items,
  onNew,
  onEdit,
  onDelete,
  onReorder,
}: {
  title: string;
  icon: typeof User;
  scope: TodoScope;
  items: Todo[];
  onNew: () => void;
  onEdit: (t: Todo) => void;
  onDelete: (t: Todo) => void;
  onReorder: (ids: string[]) => void;
}) {
  const { toggleDone } = useTodos();
  const [dragId, setDragId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const onDragStart = (e: React.DragEvent, id: string) => {
    setDragId(id);
    e.dataTransfer.effectAllowed = "move";
  };
  const onDragOver = (e: React.DragEvent, overId: string) => {
    e.preventDefault();
    if (!dragId || dragId === overId) return;
    const ids = items.map((t) => t.id);
    const from = ids.indexOf(dragId);
    const to = ids.indexOf(overId);
    if (from === -1 || to === -1) return;
    ids.splice(from, 1);
    ids.splice(to, 0, dragId);
    onReorder(ids);
  };
  const onDragEnd = () => setDragId(null);

  return (
    <div className="hive-card p-3">
      <div className="flex items-center gap-2 px-1 pb-2 border-b mb-2">
        <Icon className="w-3.5 h-3.5 text-muted-foreground" />
        <span className="text-[12px] font-medium">{title}</span>
        <span className="text-[11px] text-muted-foreground ml-auto">{items.length}</span>
        <Button size="sm" variant="ghost" onClick={onNew} className="h-6 px-1.5 text-[11px]">
          <Plus className="w-3 h-3" />
        </Button>
      </div>
      {items.length === 0 ? (
        <div className="text-[12px] text-muted-foreground px-1 py-8 text-center">
          <CheckSquare className="w-4 h-4 mx-auto mb-2 opacity-40" />
          Nothing here yet.
        </div>
      ) : (
        <ul className="space-y-1">
          <AnimatePresence initial={false}>
            {items.map((t) => (
              <motion.li
                key={t.id}
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, height: 0 }}
                className={cn(
                  "group rounded border border-transparent hover:border-border hover:bg-accent/30 transition-colors",
                  dragId === t.id && "opacity-40"
                )}
                draggable
                onDragStart={(e) => onDragStart(e as unknown as React.DragEvent, t.id)}
                onDragOver={(e) => onDragOver(e as unknown as React.DragEvent, t.id)}
                onDragEnd={onDragEnd}
              >
                <div className="flex items-start gap-1.5 px-1.5 py-1.5">
                  <GripVertical className="w-3 h-3 text-muted-foreground/50 mt-1 cursor-grab shrink-0" />
                  <input
                    type="checkbox"
                    checked={t.status === "done"}
                    onChange={() => toggleDone(t)}
                    className="mt-0.5 accent-primary shrink-0"
                  />
                  <button
                    className="flex-1 min-w-0 text-left"
                    onClick={() => setExpanded(expanded === t.id ? null : t.id)}
                  >
                    <div className={cn("text-[13px] leading-tight truncate", t.status === "done" && "line-through text-muted-foreground")}>
                      {t.title}
                    </div>
                    <div className="text-[11px] text-muted-foreground flex items-center gap-2 mt-0.5 flex-wrap">
                      <PriorityPill priority={t.priority} />
                      <StatusPill status={t.status} />
                      {t.due_date && (
                        <span>
                          Due {new Date(t.due_date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                        </span>
                      )}
                      {t.subtasks.length > 0 && (
                        <span>
                          {t.subtasks.filter((s) => s.done).length}/{t.subtasks.length} subtasks
                        </span>
                      )}
                      {scope === "group" && t.comments.length > 0 && (
                        <span className="flex items-center gap-0.5">
                          <MessageSquare className="w-3 h-3" />
                          {t.comments.length}
                        </span>
                      )}
                    </div>
                    {t.progress > 0 && t.status !== "done" && (
                      <Progress value={t.progress} className="h-1 mt-1.5" />
                    )}
                  </button>
                  <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                    <Link to="/timer">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 w-6 p-0 text-primary hover:text-primary hover:bg-primary/10"
                        title="Start study timer for this task"
                      >
                        <Play className="w-3 h-3 fill-primary/20" />
                      </Button>
                    </Link>
                    <Button variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={() => onEdit(t)}>
                      <Pencil className="w-3 h-3" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 w-6 p-0 text-destructive hover:text-destructive"
                      onClick={() => onDelete(t)}
                    >
                      <Trash2 className="w-3 h-3" />
                    </Button>
                    <button
                      className="h-6 w-6 grid place-items-center text-muted-foreground hover:text-foreground"
                      onClick={() => setExpanded(expanded === t.id ? null : t.id)}
                    >
                      {expanded === t.id ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                    </button>
                  </div>
                </div>
                {expanded === t.id && <TaskDetails todo={t} />}
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </div>
  );
}

function TaskDetails({ todo }: { todo: Todo }) {
  const { addSubtask, toggleSubtask, removeSubtask, addComment, update } = useTodos();
  const { user } = useAuth();
  const { members } = useLiveSessions();
  const [subInput, setSubInput] = useState("");
  const [commentInput, setCommentInput] = useState("");

  return (
    <div className="pl-8 pr-2 pb-3 space-y-3 border-t bg-accent/10">
      {todo.notes && <div className="text-[12px] text-muted-foreground whitespace-pre-wrap pt-2">{todo.notes}</div>}

      <div className="space-y-1 pt-2">
        <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Subtasks</div>
        {todo.subtasks.map((s) => (
          <div key={s.id} className="flex items-center gap-2 group/sub">
            <input
              type="checkbox"
              checked={s.done}
              onChange={() => toggleSubtask(todo, s.id)}
              className="accent-primary"
            />
            <span className={cn("text-[12.5px] flex-1", s.done && "line-through text-muted-foreground")}>{s.title}</span>
            {todo.creator_id === user?.id && (
              <button onClick={() => removeSubtask(todo, s.id)} className="text-muted-foreground opacity-0 group-hover/sub:opacity-100">
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        ))}
        {todo.creator_id === user?.id && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (subInput.trim()) {
                addSubtask(todo, subInput.trim());
                setSubInput("");
              }
            }}
            className="flex gap-1.5"
          >
            <Input value={subInput} onChange={(e) => setSubInput(e.target.value)} placeholder="Add subtask…" className="h-7 text-[12px]" />
            <Button type="submit" size="sm" variant="outline" className="h-7 px-2 text-[11px]">Add</Button>
          </form>
        )}
      </div>

      <div className="flex items-center gap-2 pt-1">
        <span className="text-[11px] uppercase tracking-wider text-muted-foreground">Progress</span>
        <Input
          type="number"
          min={0}
          max={100}
          value={todo.progress}
          onChange={(e) => update(todo.id, { progress: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
          className="h-7 w-20 text-[12px]"
          disabled={todo.creator_id !== user?.id}
        />
        <span className="text-[11px] text-muted-foreground">%</span>
      </div>

      {todo.scope === "group" && (
        <div className="space-y-1.5 pt-1">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Comments</div>
          {todo.comments.map((c) => {
            const author = members.find((m) => m.user_id === c.author_id);
            return (
              <div key={c.id} className="flex items-start gap-2">
                <Avatar className="w-5 h-5">
                  {author?.avatar_url && <AvatarImage src={author.avatar_url} />}
                  <AvatarFallback className="text-[9px]">{author?.initials ?? "?"}</AvatarFallback>
                </Avatar>
                <div className="flex-1">
                  <div className="text-[11.5px]">
                    <span className="font-medium">{author?.name ?? "Member"}</span>{" "}
                    <span className="text-muted-foreground">· {new Date(c.created_at).toLocaleString()}</span>
                  </div>
                  <div className="text-[12.5px] whitespace-pre-wrap">{c.body}</div>
                </div>
              </div>
            );
          })}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (commentInput.trim()) {
                addComment(todo, commentInput.trim());
                setCommentInput("");
              }
            }}
            className="flex gap-1.5"
          >
            <Input value={commentInput} onChange={(e) => setCommentInput(e.target.value)} placeholder="Add comment…" className="h-7 text-[12px]" />
            <Button type="submit" size="sm" variant="outline" className="h-7 px-2 text-[11px]">Send</Button>
          </form>
        </div>
      )}
    </div>
  );
}

function TaskEditor({ scope, todo, onClose }: { scope: TodoScope; todo?: Todo; onClose: () => void }) {
  const { create, update } = useTodos();
  const { members } = useLiveSessions();
  const [title, setTitle] = useState(todo?.title ?? "");
  const [notes, setNotes] = useState(todo?.notes ?? "");
  const [priority, setPriority] = useState<TodoPriority>(todo?.priority ?? "medium");
  const [dueDate, setDueDate] = useState(todo?.due_date ? todo.due_date.slice(0, 10) : "");
  const [status, setStatus] = useState<TodoStatus>(todo?.status ?? "todo");
  const [taskScope, setTaskScope] = useState<TodoScope>(todo?.scope ?? scope);
  const [assignees, setAssignees] = useState<string[]>(todo?.assignees ?? []);
  const [busy, setBusy] = useState(false);

  const toggleAssignee = (id: string) =>
    setAssignees((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const submit = async () => {
    if (!title.trim()) {
      toast.error("Title is required");
      return;
    }
    setBusy(true);
    try {
      if (todo) {
        await update(todo.id, {
          title: title.trim(),
          notes: notes.trim() || null,
          priority,
          status,
          due_date: dueDate ? new Date(dueDate).toISOString() : null,
          assignees: taskScope === "group" ? assignees : [],
          scope: taskScope,
        });
        toast.success("Task updated");
      } else {
        await create({
          scope: taskScope,
          title: title.trim(),
          notes: notes.trim() || null,
          priority,
          due_date: dueDate ? new Date(dueDate).toISOString() : null,
          assignees: taskScope === "group" ? assignees : [],
        });
        toast.success("Task created");
      }
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ResponsiveSheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={todo ? "Edit task" : "New task"}
      footer={
        <div className="flex w-full gap-2 sm:justify-end">
          <Button variant="outline" onClick={onClose} className="flex-1 sm:flex-initial">
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy} className="flex-1 sm:flex-initial">
            {todo ? "Save" : "Create"}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Task title" autoFocus />
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes (optional)" rows={3} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <div className="text-[11px] text-muted-foreground mb-1">Scope</div>
            <Select value={taskScope} onValueChange={(v) => setTaskScope(v as TodoScope)}>
              <SelectTrigger className="h-8 text-[12.5px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="personal">Personal</SelectItem>
                <SelectItem value="group">Group</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <div className="text-[11px] text-muted-foreground mb-1">Priority</div>
            <Select value={priority} onValueChange={(v) => setPriority(v as TodoPriority)}>
              <SelectTrigger className="h-8 text-[12.5px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="low">Low</SelectItem>
                <SelectItem value="medium">Medium</SelectItem>
                <SelectItem value="high">High</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <div className="text-[11px] text-muted-foreground mb-1">Due date</div>
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="h-8 text-[12.5px]" />
          </div>
          {todo && (
            <div>
              <div className="text-[11px] text-muted-foreground mb-1">Status</div>
              <Select value={status} onValueChange={(v) => setStatus(v as TodoStatus)}>
                <SelectTrigger className="h-8 text-[12.5px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="todo">To do</SelectItem>
                  <SelectItem value="in_progress">In progress</SelectItem>
                  <SelectItem value="done">Done</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
        {taskScope === "group" && (
          <div>
            <div className="text-[11px] text-muted-foreground mb-1">Assign members</div>
            <div className="flex flex-wrap gap-1.5">
              {members.map((m) => (
                <button
                  key={m.user_id}
                  onClick={() => toggleAssignee(m.user_id)}
                  className={cn(
                    "flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11.5px]",
                    assignees.includes(m.user_id) ? "border-primary bg-primary/10" : "hover:bg-accent"
                  )}
                  type="button"
                >
                  <Avatar className="w-4 h-4">
                    {m.avatar_url && <AvatarImage src={m.avatar_url} />}
                    <AvatarFallback className="text-[9px]">{m.initials}</AvatarFallback>
                  </Avatar>
                  {m.name}
                </button>
              ))}
              {members.length === 0 && <span className="text-[11.5px] text-muted-foreground">No teammates yet.</span>}
            </div>
          </div>
        )}
      </div>
    </ResponsiveSheet>
  );
}

function PriorityPill({ priority }: { priority: TodoPriority }) {
  const map: Record<TodoPriority, string> = {
    low: "text-muted-foreground border-border",
    medium: "text-status-reading border-status-reading/40",
    high: "text-destructive border-destructive/40",
  };
  return <span className={cn("text-[10px] uppercase tracking-wider border rounded px-1 py-[1px]", map[priority])}>{priority}</span>;
}

function StatusPill({ status }: { status: TodoStatus }) {
  const map: Record<TodoStatus, string> = {
    todo: "text-muted-foreground border-border",
    in_progress: "text-primary border-primary/40",
    done: "text-status-studying border-status-studying/40",
  };
  const label = status === "in_progress" ? "in progress" : status;
  return <span className={cn("text-[10px] uppercase tracking-wider border rounded px-1 py-[1px]", map[status])}>{label}</span>;
}

// ─────────────────────────────────────────────────────────────────────────────
// Projects Section
// ─────────────────────────────────────────────────────────────────────────────

function ProjectsSection() {
  const { projects } = useProjects();

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="text-[12.5px] text-muted-foreground">
          Track and organize collaborative academic projects.
        </div>
        <Button size="sm" onClick={() => openQuickAdd("project")} className="h-8 gap-1.5 text-[12.5px] shrink-0">
          <Plus className="w-3.5 h-3.5" /> <span>New project</span>
        </Button>
      </div>

      {projects.length === 0 ? (
        <div className="hive-card p-10 text-center text-[13px] text-muted-foreground">
          <FolderKanban className="w-5 h-5 mx-auto mb-2 opacity-40" />
          No projects yet. Create one to start collaborating.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {projects.map((p) => {
            const dueDate = p.due_date;
            const createdAt = p.created_at;
            return (
              <div key={p.id} className="hive-card p-3.5">
                <div className="text-[13px] font-medium">{p.title}</div>
                {p.notes && <div className="text-[12px] text-muted-foreground mt-1 line-clamp-2">{p.notes}</div>}
                <div className="flex items-center gap-3 mt-3 text-[11px] text-muted-foreground">
                  {dueDate && (
                    <span className="flex items-center gap-1">
                      <CalendarDays className="w-3 h-3" />
                      {new Date(dueDate).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                    </span>
                  )}
                  <span className="ml-auto">{new Date(createdAt).toLocaleDateString()}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
