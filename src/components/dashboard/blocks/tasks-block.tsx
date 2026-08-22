import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  CheckSquare,
  Plus,
  ArrowUpRight,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Square,
  Calendar,
} from "lucide-react";
import { DashboardCard } from "../common/dashboard-card";
import { DashboardCardSkeleton } from "../common/dashboard-skeleton";
import { useDashboardTasks } from "../hooks/use-dashboard-tasks";
import { openQuickAdd } from "@/lib/hive-store";
import { Badge } from "@/components/ui/badge";
import { type Todo } from "@/lib/todos";
import { cn } from "@/lib/utils";

type TaskTab = "pending" | "upcoming" | "completed";

export function TasksBlock() {
  const {
    pendingTasks,
    highPriorityTasks,
    recentlyCompleted,
    upcoming72hTasks,
    totalPendingCount,
    loading,
    toggleDone,
  } = useDashboardTasks();

  const [activeTab, setActiveTab] = useState<TaskTab>("pending");

  const formatDueDate = (dateStr: string | null) => {
    if (!dateStr) return null;
    const date = new Date(dateStr);
    const now = new Date();
    const isToday =
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate();

    if (isToday) return "Today";

    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const isTomorrow =
      date.getFullYear() === tomorrow.getFullYear() &&
      date.getMonth() === tomorrow.getMonth() &&
      date.getDate() === tomorrow.getDate();

    if (isTomorrow) return "Tomorrow";

    return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  };

  const getPriorityBadge = (priority: Todo["priority"]) => {
    switch (priority) {
      case "high":
        return (
          <span className="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-destructive/15 text-destructive border border-destructive/20 shrink-0">
            High
          </span>
        );
      case "medium":
        return (
          <span className="px-1.5 py-0.2 rounded text-[10px] font-medium bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/20 shrink-0">
            Med
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <DashboardCard
      title="Tasks & Deadlines"
      icon={<CheckSquare className="w-4 h-4 text-primary" />}
      badge={
        totalPendingCount > 0 ? (
          <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 font-mono font-bold">
            {totalPendingCount}
          </Badge>
        ) : null
      }
      action={
        <div className="flex items-center gap-2">
          <button
            onClick={() => openQuickAdd("task")}
            className="text-xs font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Task</span>
          </button>
          <span className="text-border/80">|</span>
          <Link
            to="/tasks"
            className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-0.5"
          >
            <span>All</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      }
    >
      {/* Sub-tabs header */}
      <div className="flex items-center gap-1 p-1 bg-muted/40 rounded-xl mb-3 text-xs">
        <button
          onClick={() => setActiveTab("pending")}
          className={cn(
            "flex-1 py-1 px-2 rounded-lg font-medium transition-all text-center cursor-pointer",
            activeTab === "pending"
              ? "bg-card text-foreground shadow-xs font-semibold"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          Pending ({totalPendingCount})
        </button>
        <button
          onClick={() => setActiveTab("upcoming")}
          className={cn(
            "flex-1 py-1 px-2 rounded-lg font-medium transition-all text-center cursor-pointer",
            activeTab === "upcoming"
              ? "bg-card text-foreground shadow-xs font-semibold"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          Due in 72h ({upcoming72hTasks.length})
        </button>
        <button
          onClick={() => setActiveTab("completed")}
          className={cn(
            "flex-1 py-1 px-2 rounded-lg font-medium transition-all text-center cursor-pointer",
            activeTab === "completed"
              ? "bg-card text-foreground shadow-xs font-semibold"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          Done ({recentlyCompleted.length})
        </button>
      </div>

      {loading ? (
        <DashboardCardSkeleton lines={4} />
      ) : activeTab === "pending" ? (
        pendingTasks.length === 0 ? (
          <div className="py-8 flex flex-col items-center justify-center text-center rounded-xl border border-dashed border-border/70 bg-muted/20 px-3">
            <div className="w-9 h-9 rounded-full bg-emerald-500/10 text-emerald-500 grid place-items-center mb-2">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <p className="text-xs font-semibold text-foreground">You're all caught up!</p>
            <p className="text-[11px] text-muted-foreground mt-0.5 mb-3">
              No pending tasks right now. Relax or plan ahead.
            </p>
            <button
              onClick={() => openQuickAdd("task")}
              className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Task</span>
            </button>
          </div>
        ) : (
          <div className="space-y-1.5">
            {pendingTasks.slice(0, 5).map((task) => {
              const due = formatDueDate(task.due_date);
              const isOverdue =
                task.due_date && new Date(task.due_date).getTime() < Date.now() && due !== "Today";

              return (
                <div
                  key={task.id}
                  onClick={() => toggleDone(task.id)}
                  className="group flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-muted/40 border border-transparent hover:border-border/60 transition-colors cursor-pointer text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <Square className="w-4 h-4 text-muted-foreground/70 group-hover:text-primary transition-colors shrink-0" />
                    <span className="font-medium text-foreground truncate">{task.title}</span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {getPriorityBadge(task.priority)}
                    {due && (
                      <span
                        className={cn(
                          "flex items-center gap-1 text-[11px] font-medium font-mono",
                          isOverdue
                            ? "text-destructive font-semibold"
                            : due === "Today"
                            ? "text-amber-600 dark:text-amber-400"
                            : "text-muted-foreground"
                        )}
                      >
                        <Calendar className="w-3 h-3" />
                        <span>{due}</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : activeTab === "upcoming" ? (
        upcoming72hTasks.length === 0 ? (
          <div className="py-8 flex flex-col items-center justify-center text-center rounded-xl border border-dashed border-border/70 bg-muted/20 px-3">
            <Clock className="w-6 h-6 text-muted-foreground/40 mb-1.5" />
            <p className="text-xs font-semibold text-foreground">No urgent deadlines</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Nothing due in the next 72 hours.
            </p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {upcoming72hTasks.map((task) => (
              <div
                key={task.id}
                onClick={() => toggleDone(task.id)}
                className="group flex items-center justify-between gap-3 p-2.5 rounded-xl bg-amber-500/5 border border-amber-500/20 hover:bg-amber-500/10 transition-colors cursor-pointer text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span className="font-semibold text-foreground truncate">{task.title}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0 font-mono text-[11px] text-amber-600 dark:text-amber-400 font-semibold">
                  <span>{formatDueDate(task.due_date)}</span>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        recentlyCompleted.length === 0 ? (
          <div className="py-8 flex flex-col items-center justify-center text-center rounded-xl border border-dashed border-border/70 bg-muted/20 px-3">
            <p className="text-xs font-medium text-muted-foreground">No tasks completed yet</p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {recentlyCompleted.map((task) => (
              <div
                key={task.id}
                onClick={() => toggleDone(task.id)}
                className="group flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-muted/30 transition-colors cursor-pointer text-xs opacity-75 hover:opacity-100"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span className="line-through text-muted-foreground truncate">{task.title}</span>
                </div>
                <span className="text-[10px] text-muted-foreground font-mono shrink-0">
                  {task.completed_at
                    ? new Date(task.completed_at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : "Done"}
                </span>
              </div>
            ))}
          </div>
        )
      )}
    </DashboardCard>
  );
}
