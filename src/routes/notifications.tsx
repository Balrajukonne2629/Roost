import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useNotifications } from "@/lib/services/notification.service";
import type { NotificationItem, NotificationType } from "@/lib/repositories/notification.repository";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Bell, BellRing, CheckSquare, Calendar, BookOpen, UserPlus,
  Megaphone, Award, Timer, Trash2, Check, Search, WifiOff, ExternalLink
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export const Route = createFileRoute("/notifications")({
  head: () => ({
    meta: [
      { title: "Notification Center · Roost" },
      { name: "description", content: "Central notification inbox for tasks, study goals, team events, and announcements." },
    ],
  }),
  component: NotificationCenterPage,
});

function formatRelativeTime(iso: string): string {
  try {
    const d = new Date(iso);
    const now = new Date();
    const diffSec = Math.floor((now.getTime() - d.getTime()) / 1000);

    if (diffSec < 60) return "Just now";
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  } catch {
    return iso;
  }
}

function getNotificationMeta(type: NotificationType) {
  if (type.startsWith("task")) {
    return { icon: CheckSquare, label: "Task", className: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20" };
  }
  if (type.startsWith("study")) {
    return { icon: type.includes("goal") ? Award : Timer, label: "Study", className: "bg-blue-500/10 text-blue-600 border-blue-500/20" };
  }
  if (type.startsWith("calendar")) {
    return { icon: Calendar, label: "Calendar", className: "bg-purple-500/10 text-purple-600 border-purple-500/20" };
  }
  if (type.startsWith("resource")) {
    return { icon: BookOpen, label: "Resource", className: "bg-amber-500/10 text-amber-600 border-amber-500/20" };
  }
  if (type.startsWith("team")) {
    return { icon: UserPlus, label: "Team", className: "bg-indigo-500/10 text-indigo-600 border-indigo-500/20" };
  }
  if (type === "workspace_announcement") {
    return { icon: Megaphone, label: "Announcement", className: "bg-rose-500/10 text-rose-600 border-rose-500/20" };
  }
  return { icon: Bell, label: "System", className: "bg-muted text-muted-foreground" };
}

const DEFAULT_DEMO_NOTIFICATIONS: NotificationItem[] = [
  {
    id: "notif-1",
    type: "task_due_soon",
    title: "Task Due Soon",
    description: 'Task "Complete System Architecture Diagram" is due in 2 hours.',
    user_id: "demo",
    read: false,
    entity_type: "task",
    entity_id: "tsk-1",
    created_at: new Date(Date.now() - 15 * 60000).toISOString(),
  },
  {
    id: "notif-2",
    type: "study_goal_achieved",
    title: "Weekly Focus Goal Met!",
    description: "Congratulations! You completed 10 hours of Weekly Focus hours.",
    user_id: "demo",
    read: false,
    entity_type: "study_goal",
    entity_id: "goal-1",
    created_at: new Date(Date.now() - 45 * 60000).toISOString(),
  },
  {
    id: "notif-3",
    type: "resource_uploaded",
    title: "New Vault Resource Uploaded",
    description: 'Sarah Chen uploaded "React Hooks Best Practices Guide.pdf" to Knowledge Vault.',
    user_id: "demo",
    read: true,
    entity_type: "vault_item",
    entity_id: "vault-1",
    created_at: new Date(Date.now() - 3 * 3600000).toISOString(),
  },
  {
    id: "notif-4",
    type: "workspace_announcement",
    title: "Workspace Announcement",
    description: "Scheduled maintenance will occur tonight at 02:00 UTC.",
    user_id: "demo",
    read: true,
    created_at: new Date(Date.now() - 24 * 3600000).toISOString(),
  },
];

function NotificationCenterPage() {
  const { notifications: liveNotifs, unreadCount, isOnline, markAsRead, markAllAsRead, deleteNotification } = useNotifications();

  const [q, setQ] = useState("");
  const [filterTab, setFilterTab] = useState<"all" | "unread" | "tasks" | "study" | "calendar" | "resources" | "team" | "system">("all");

  const displayNotifications = useMemo(() => {
    return liveNotifs.length > 0 ? liveNotifs : DEFAULT_DEMO_NOTIFICATIONS;
  }, [liveNotifs]);

  const filteredNotifications = useMemo(() => {
    return displayNotifications.filter((n) => {
      if (filterTab === "unread" && n.read) return false;
      if (filterTab === "tasks" && !n.type.startsWith("task")) return false;
      if (filterTab === "study" && !n.type.startsWith("study")) return false;
      if (filterTab === "calendar" && !n.type.startsWith("calendar")) return false;
      if (filterTab === "resources" && !n.type.startsWith("resource")) return false;
      if (filterTab === "team" && !n.type.startsWith("team")) return false;
      if (filterTab === "system" && !n.type.startsWith("system") && n.type !== "workspace_announcement") return false;

      if (q && !`${n.title} ${n.description}`.toLowerCase().includes(q.toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [displayNotifications, filterTab, q]);

  const handleMarkAllRead = async () => {
    await markAllAsRead();
    toast.success("Marked all notifications as read");
  };

  return (
    <div className="p-4 lg:p-6 max-w-[1400px] mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Inbox & Alerts</div>
          <div className="flex items-center gap-2 mt-0.5">
            <h1 className="text-lg font-semibold tracking-tight">Notification Center</h1>
            {unreadCount > 0 && (
              <Badge variant="secondary" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 text-[11px] font-medium">
                {unreadCount} Unread
              </Badge>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {!isOnline && (
            <Badge variant="secondary" className="gap-1.5 text-[11px] bg-amber-500/10 text-amber-600 border-amber-500/20 font-medium">
              <WifiOff className="w-3.5 h-3.5" /> Offline - showing cached notifications
            </Badge>
          )}

          <Button
            size="sm"
            variant="outline"
            onClick={handleMarkAllRead}
            disabled={unreadCount === 0}
            className="h-8 text-[12px] gap-1.5"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Mark All as Read</span>
          </Button>
        </div>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="flex flex-col md:flex-row gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search notifications by title or text..."
            className="pl-8 h-8 text-[12.5px]"
          />
        </div>

        <Tabs value={filterTab} onValueChange={(v) => setFilterTab(v as any)}>
          <TabsList className="h-8">
            <TabsTrigger value="all" className="text-[12px]">All</TabsTrigger>
            <TabsTrigger value="unread" className="text-[12px]">Unread ({unreadCount})</TabsTrigger>
            <TabsTrigger value="tasks" className="text-[12px]">Tasks</TabsTrigger>
            <TabsTrigger value="study" className="text-[12px]">Study</TabsTrigger>
            <TabsTrigger value="calendar" className="text-[12px]">Calendar</TabsTrigger>
            <TabsTrigger value="resources" className="text-[12px]">Resources</TabsTrigger>
            <TabsTrigger value="team" className="text-[12px]">Team</TabsTrigger>
            <TabsTrigger value="system" className="text-[12px]">System</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* Notification Cards Feed */}
      {displayNotifications.length === 0 ? (
        <div className="hive-card p-10 text-center text-[13px] text-muted-foreground">
          <Bell className="w-6 h-6 mx-auto mb-2 opacity-40" />
          Your notification inbox is clean and empty!
        </div>
      ) : filteredNotifications.length === 0 ? (
        <div className="hive-card p-10 text-center text-[13px] text-muted-foreground">
          <Search className="w-5 h-5 mx-auto mb-2 opacity-40" />
          No notifications match your search or selected filter.
        </div>
      ) : (
        <div className="hive-card divide-y overflow-hidden">
          {filteredNotifications.map((notif) => {
            const meta = getNotificationMeta(notif.type);
            const Icon = meta.icon;

            return (
              <div
                key={notif.id}
                className={cn(
                  "flex items-start justify-between gap-3 p-3.5 transition-colors",
                  !notif.read ? "bg-muted/40 font-medium" : "hover:bg-muted/20 text-muted-foreground"
                )}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border mt-0.5", meta.className)}>
                    <Icon className="w-4 h-4" />
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={cn("text-[13px] truncate", !notif.read ? "text-foreground font-semibold" : "text-foreground/90")}>
                        {notif.title}
                      </span>

                      {!notif.read && (
                        <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" title="Unread" />
                      )}

                      <Badge variant="secondary" className={cn("text-[9.5px] px-1.5 py-0 font-normal", meta.className)}>
                        {meta.label}
                      </Badge>
                    </div>

                    <p className="text-[12.5px] text-muted-foreground leading-snug">
                      {notif.description}
                    </p>

                    <div className="text-[11px] text-muted-foreground/80 pt-0.5 flex items-center gap-2">
                      <span>{formatRelativeTime(notif.created_at)}</span>
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1 shrink-0">
                  {!notif.read && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => markAsRead(notif.id)}
                      className="h-7 px-2 text-[11px] gap-1 hover:bg-muted text-muted-foreground hover:text-foreground"
                      title="Mark as read"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Mark Read</span>
                    </Button>
                  )}

                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => deleteNotification(notif.id)}
                    className="h-7 px-2 text-[11px] text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                    title="Delete notification"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
