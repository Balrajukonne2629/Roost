import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { tasksRepository } from "@/lib/repositories/tasks.repository";
import { networkStatusService } from "@/lib/offline/use-network-status";
import { syncQueueManager } from "@/lib/offline/sync-queue.model";
import { getOfflineTasks, saveOfflineTask, removeOfflineTask } from "@/lib/offline/offline-tasks-cache";
import { notificationService } from "@/lib/services/notification.service";
import { deterministicRemindersService } from "@/lib/services/deterministic-reminders.service";
import { logDiagnostic } from "@/lib/error-capture";

export type TodoPriority = "low" | "medium" | "high";
export type TodoStatus = "todo" | "in_progress" | "done";
export type TodoScope = "personal" | "group";

export interface Subtask { id: string; title: string; done: boolean }
export interface TodoComment { id: string; author_id: string; body: string; created_at: string }
export interface TodoAttachment { id: string; name: string; url: string; size?: number }

export interface Todo {
  id: string;
  creator_id: string;
  scope: TodoScope;
  title: string;
  notes: string | null;
  priority: TodoPriority;
  status: TodoStatus;
  progress: number;
  due_date: string | null;
  position: number;
  assignees: string[];
  subtasks: Subtask[];
  comments: TodoComment[];
  attachments: TodoAttachment[];
  created_at: string;
  updated_at: string;
  // v4.1 additions
  completed_at: string | null;
  activity_id: string | null;
}

type NewTodo = {
  scope: TodoScope;
  title: string;
  notes?: string | null;
  priority?: TodoPriority;
  due_date?: string | null;
  assignees?: string[];
  subtasks?: Subtask[];
};

interface Ctx {
  todos: Todo[];
  personal: Todo[];
  group: Todo[];
  ready: boolean;
  create: (t: NewTodo) => Promise<Todo | null>;
  update: (id: string, patch: Partial<Todo>) => Promise<void>;
  remove: (id: string) => Promise<void>;
  toggleDone: (t: Todo | string) => Promise<void>;
  toggleTodo: (t: Todo | string) => Promise<void>;
  reorder: (scope: TodoScope, orderedIds: string[]) => Promise<void>;
  addSubtask: (t: Todo, title: string) => Promise<void>;
  toggleSubtask: (t: Todo, subId: string) => Promise<void>;
  removeSubtask: (t: Todo, subId: string) => Promise<void>;
  addComment: (t: Todo, body: string) => Promise<void>;
}

const TodoCtx = createContext<Ctx | null>(null);
const uid = () => Math.random().toString(36).slice(2, 10);

export function TodosProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [todos, setTodos] = useState<Todo[]>([]);
  const [ready, setReady] = useState(false);
  const inFlightRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!user) { setTodos([]); setReady(false); return; }
    let cancelled = false;

    (async () => {
      try {
        // Fetch via TaskRepository
        const remoteTasks = await tasksRepository.getAll({ orderBy: { field: "position", ascending: true } });
        const offlineTasks = getOfflineTasks();

        // Merge remote and offline tasks (Last Modified Wins / deduplication)
        const taskMap = new Map<string, Todo>();
        (remoteTasks as unknown as Todo[]).forEach((t) => taskMap.set(t.id, t));
        offlineTasks.forEach((t) => {
          const existing = taskMap.get(t.id);
          if (!existing || new Date(t.updated_at) > new Date(existing.updated_at)) {
            taskMap.set(t.id, t);
          }
        });

        if (!cancelled) {
          setTodos(Array.from(taskMap.values()));
          setReady(true);
        }
      } catch (err) {
        logDiagnostic("TODOS", "Failed to load tasks from repository", err);
        // Fallback to offline tasks if query fails
        const offline = getOfflineTasks();
        if (!cancelled) {
          setTodos(offline);
          setReady(true);
        }
      }
    })();

    // Realtime channel for remote updates when online
    const ch = supabase
      .channel("todos-ch")
      .on("postgres_changes", { event: "*", schema: "public", table: "todos" }, (payload) => {
        setTodos((prev) => {
          if (payload.eventType === "DELETE") return prev.filter((t) => t.id !== (payload.old as Todo).id);
          const row = payload.new as Todo;
          const idx = prev.findIndex((t) => t.id === row.id);
          if (idx === -1) {
            if (payload.eventType === "INSERT" && row.scope === "group" && row.creator_id !== user.id) {
              toast(`New group task: ${row.title}`);
            }
            return [...prev, row];
          }
          const next = prev.slice(); next[idx] = row; return next;
        });
      })
      .subscribe();

    return () => { cancelled = true; supabase.removeChannel(ch); };
  }, [user]);

  const create: Ctx["create"] = useCallback(async (t) => {
    if (!user) { toast.error("Sign in required"); return null; }
    const maxPos = todos.filter((x) => x.scope === t.scope).reduce((m, x) => Math.max(m, x.position), 0);
    const nowIso = new Date().toISOString();

    const payload = {
      creator_id: user.id,
      scope: t.scope,
      title: t.title,
      notes: t.notes ?? null,
      priority: t.priority ?? "medium",
      status: "todo",
      progress: 0,
      due_date: t.due_date ?? null,
      assignees: t.assignees ?? [],
      subtasks: (t.subtasks ?? []) as unknown,
      comments: [],
      attachments: [],
      position: maxPos + 1,
      created_at: nowIso,
      updated_at: nowIso,
      completed_at: null,
      activity_id: null,
    };

    if (networkStatusService.isOnline) {
      try {
        const created = await tasksRepository.create(payload as never);
        const taskObj = created as unknown as Todo;
        setTodos((prev) => [...prev.filter((x) => x.id !== taskObj.id), taskObj]);

        // Dispatch notification & schedule reminder
        notificationService.dispatchNotification({
          type: "task_assigned",
          title: "New Task Created",
          description: `Task "${taskObj.title}" was added to your workspace.`,
          user_id: user.id,
          entity_type: "task",
          entity_id: taskObj.id,
        });

        if (taskObj.due_date) {
          deterministicRemindersService.scheduleTaskDueReminder({
            id: taskObj.id,
            title: taskObj.title,
            dueDate: taskObj.due_date,
          });
        }

        return taskObj;
      } catch (error) {
        logDiagnostic("TODOS", "Failed to create task", { payload, error });
        toast.error(error instanceof Error ? error.message : "Couldn't create task. Please try again.");
        return null;
      }
    } else {
      // Offline mode: save locally & queue create operation
      const localId = `local-task-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
      const localTask: Todo = {
        id: localId,
        ...(payload as unknown as Omit<Todo, "id">),
        subtasks: (t.subtasks ?? []) as Subtask[],
        comments: [],
        attachments: [],
        status: "todo",
        progress: 0,
        completed_at: null,
        activity_id: null,
      };

      saveOfflineTask(localTask);
      syncQueueManager.enqueue("task", "create", payload as Record<string, unknown>);
      setTodos((prev) => [...prev, localTask]);
      toast.info("Task saved offline");
      return localTask;
    }
  }, [user, todos]);

  const update: Ctx["update"] = useCallback(async (id, patch) => {
    // Centralize completed_at/progress when status transitions to/from "done"
    // so every caller (TaskEditor, toggleDone, etc.) gets correct values automatically.
    const statusEnrichment: Record<string, unknown> = {};
    if ("status" in patch) {
      const existing = todos.find((t) => t.id === id);
      if (patch.status === "done" && existing?.status !== "done") {
        statusEnrichment.completed_at = new Date().toISOString();
        statusEnrichment.progress = 100;
      } else if (patch.status !== "done" && existing?.status === "done") {
        statusEnrichment.completed_at = null;
      }
    }
    const updatedPatch = {
      ...statusEnrichment,
      ...patch,
      updated_at: new Date().toISOString(),
    };

    const previousTodos = todos;
    const existing = todos.find((t) => t.id === id);

    // Optimistic UI update
    setTodos((prev) =>
      prev.map((t) => (t.id === id ? { ...t, ...updatedPatch } : t))
    );

    if (networkStatusService.isOnline) {
      try {
        await tasksRepository.update(id, updatedPatch as never);
      } catch (error: any) {
        // Roll back optimistic state on failure
        setTodos(previousTodos);
        console.error("❌ [useTodos.update] Update failed:", {
          id,
          patch: updatedPatch,
          error,
          message: error?.message,
          code: error?.code,
          details: error?.details,
          hint: error?.hint,
          status: error?.status,
        });
        logDiagnostic("TODOS", "Failed to update task", {
          id,
          patch: updatedPatch,
          error: {
            message: error?.message,
            code: error?.code,
            details: error?.details,
            hint: error?.hint,
          },
        });
        const userMsg = error?.message?.includes("row-level security")
          ? "You don't have permission to update this task."
          : (error?.message ? `Update failed: ${error.message} (${error.code || 'ERR'})` : (error instanceof Error ? error.message : "Couldn't update task. Please try again."));
        toast.error(userMsg);
        throw error;
      }
    } else {
      // Offline mode: update local cache & queue update operation
      if (existing) {
        const updatedTask = { ...existing, ...updatedPatch };
        saveOfflineTask(updatedTask);
      }
      syncQueueManager.enqueue("task", "update", { id, ...updatedPatch } as Record<string, unknown>);
    }
  }, [todos]);

  const remove: Ctx["remove"] = useCallback(async (id) => {
    const previousTodos = todos;
    const existing = todos.find((t) => t.id === id);

    // Optimistic UI update
    setTodos((prev) => prev.filter((t) => t.id !== id));
    removeOfflineTask(id);

    if (networkStatusService.isOnline) {
      try {
        await tasksRepository.delete(id);
      } catch (error: any) {
        // Roll back optimistic state
        setTodos(previousTodos);
        if (existing) saveOfflineTask(existing);
        logDiagnostic("TODOS", "Failed to delete task", {
          id,
          error: {
            message: error?.message,
            code: error?.code,
            details: error?.details,
            hint: error?.hint,
          },
        });
        toast.error(error instanceof Error ? error.message : "Couldn't delete task. Please try again.");
        throw error;
      }
    } else {
      // Offline mode: queue delete operation
      syncQueueManager.enqueue("task", "delete", { id });
    }
  }, [todos]);

  const toggleDone: Ctx["toggleDone"] = useCallback(async (t) => {
    const target = typeof t === "string" ? todos.find((x) => x.id === t) : t;
    if (!target) return;

    // Double-click protection: skip if already mutating
    if (inFlightRef.current.has(target.id)) return;
    inFlightRef.current.add(target.id);

    const next = target.status === "done" ? "todo" : "done";
    try {
      await update(target.id, {
        status: next,
        progress: next === "done" ? 100 : target.progress,
        // v4.1: record precise completion timestamp; clear when un-done
        completed_at: next === "done" ? new Date().toISOString() : null,
      });

      if (next === "done" && user) {
        notificationService.dispatchNotification({
          type: "task_completed",
          title: "Task Completed",
          description: `Task "${target.title}" was marked as completed.`,
          user_id: user.id,
          entity_type: "task",
          entity_id: target.id,
        });
      }
    } catch {
      // Error handled with rollback inside update()
    } finally {
      inFlightRef.current.delete(target.id);
    }
  }, [update, user, todos]);

  const reorder: Ctx["reorder"] = useCallback(async (scope, orderedIds) => {
    setTodos((prev) => {
      const map = new Map(prev.map((t) => [t.id, t] as const));
      const others = prev.filter((t) => t.scope !== scope);
      const reordered = orderedIds.map((id, i) => ({ ...(map.get(id) as Todo), position: i + 1 }));
      return [...others, ...reordered];
    });

    for (let i = 0; i < orderedIds.length; i++) {
      try {
        await update(orderedIds[i], { position: i + 1 });
      } catch {}
    }
  }, [update]);

  const addSubtask: Ctx["addSubtask"] = useCallback(async (t, title) => {
    const next = [...t.subtasks, { id: uid(), title, done: false }];
    await update(t.id, { subtasks: next });
  }, [update]);

  const toggleSubtask: Ctx["toggleSubtask"] = useCallback(async (t, subId) => {
    const next = t.subtasks.map((s) => s.id === subId ? { ...s, done: !s.done } : s);
    const doneCount = next.filter((s) => s.done).length;
    const progress = next.length ? Math.round((doneCount / next.length) * 100) : t.progress;
    await update(t.id, { subtasks: next, progress });
  }, [update]);

  const removeSubtask: Ctx["removeSubtask"] = useCallback(async (t, subId) => {
    const next = t.subtasks.filter((s) => s.id !== subId);
    await update(t.id, { subtasks: next });
  }, [update]);

  const addComment: Ctx["addComment"] = useCallback(async (t, body) => {
    if (!user) return;
    const next = [...t.comments, { id: uid(), author_id: user.id, body, created_at: new Date().toISOString() }];
    await update(t.id, { comments: next });
  }, [user, update]);

  const personal = useMemo(() => todos.filter((t) => t.scope === "personal" && t.creator_id === user?.id).sort((a, b) => a.position - b.position), [todos, user]);
  const group = useMemo(() => todos.filter((t) => t.scope === "group").sort((a, b) => a.position - b.position), [todos]);

  const value: Ctx = {
    todos, personal, group, ready,
    create, update, remove,
    toggleDone, toggleTodo: toggleDone,
    reorder, addSubtask, toggleSubtask, removeSubtask, addComment,
  };
  return <TodoCtx.Provider value={value}>{children}</TodoCtx.Provider>;
}

const FALLBACK: Ctx = {
  todos: [], personal: [], group: [], ready: false,
  create: async () => null, update: async () => {}, remove: async () => {},
  toggleDone: async () => {}, toggleTodo: async () => {}, reorder: async () => {},
  addSubtask: async () => {}, toggleSubtask: async () => {}, removeSubtask: async () => {}, addComment: async () => {},
};

export function useTodos() {
  return useContext(TodoCtx) ?? FALLBACK;
}
