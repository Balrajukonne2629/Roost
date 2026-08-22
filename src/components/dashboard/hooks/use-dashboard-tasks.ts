import { useMemo } from "react";
import { useTodos, type Todo, type TodoPriority } from "@/lib/todos";
import { useAuth } from "@/lib/auth";

const PRIORITY_ORDER: Record<TodoPriority, number> = {
  high: 1,
  medium: 2,
  low: 3,
};

export interface DashboardTasksData {
  pendingTasks: Todo[];
  highPriorityTasks: Todo[];
  recentlyCompleted: Todo[];
  upcoming72hTasks: Todo[];
  totalPendingCount: number;
  completedTodayCount: number;
  loading: boolean;
  toggleDone: (t: Todo | string) => Promise<void>;
  createTask: (title: string, priority?: TodoPriority, dueDate?: string | null) => Promise<Todo | null>;
}

export function useDashboardTasks(): DashboardTasksData {
  const { todos, ready, toggleDone, create } = useTodos();
  const { user } = useAuth();
  const now = Date.now();
  const in72Hours = now + 72 * 60 * 60 * 1000;
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const startOfTodayIso = startOfToday.toISOString();

  // Sort and categorize tasks derived dynamically on query/state change
  const { pendingTasks, highPriorityTasks, recentlyCompleted, upcoming72hTasks, completedTodayCount } =
    useMemo(() => {
      const pending: Todo[] = [];
      const completed: Todo[] = [];
      let doneToday = 0;

      for (const t of todos) {
        if (t.status === "done") {
          completed.push(t);
          if (t.completed_at && t.completed_at >= startOfTodayIso) {
            doneToday++;
          }
        } else {
          pending.push(t);
        }
      }

      // 1. Pending tasks sorted by Priority (High -> Medium -> Low), then due_date, then position
      pending.sort((a, b) => {
        const pDiff = (PRIORITY_ORDER[a.priority] || 2) - (PRIORITY_ORDER[b.priority] || 2);
        if (pDiff !== 0) return pDiff;

        if (a.due_date && b.due_date) {
          return new Date(a.due_date).getTime() - new Date(b.due_date).getTime();
        }
        if (a.due_date && !b.due_date) return -1;
        if (!a.due_date && b.due_date) return 1;

        return a.position - b.position;
      });

      // 2. High priority subset
      const highPriority = pending.filter((t) => t.priority === "high");

      // 3. Recently completed sorted by completed_at (or updated_at) DESC, max 5
      completed.sort((a, b) => {
        const timeA = new Date(a.completed_at || a.updated_at).getTime();
        const timeB = new Date(b.completed_at || b.updated_at).getTime();
        return timeB - timeA;
      });
      const recentDone = completed.slice(0, 5);

      // 4. Upcoming important items (due within 72 hours)
      const upcoming = pending.filter((t) => {
        if (!t.due_date) return false;
        const dueMs = new Date(t.due_date).getTime();
        return dueMs >= now && dueMs <= in72Hours;
      });

      return {
        pendingTasks: pending,
        highPriorityTasks: highPriority,
        recentlyCompleted: recentDone,
        upcoming72hTasks: upcoming,
        completedTodayCount: doneToday,
      };
    }, [todos, now, in72Hours, startOfTodayIso]);

  const handleCreate = async (title: string, priority: TodoPriority = "medium", dueDate?: string | null) => {
    return create({
      scope: "personal",
      title: title.trim(),
      priority,
      due_date: dueDate ?? null,
    });
  };

  return {
    pendingTasks,
    highPriorityTasks,
    recentlyCompleted,
    upcoming72hTasks,
    totalPendingCount: pendingTasks.length,
    completedTodayCount,
    loading: !ready && !!user,
    toggleDone,
    createTask: handleCreate,
  };
}
