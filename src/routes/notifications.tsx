import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useNotifications } from "@/lib/services/notification.service";
import type { NotificationItem, NotificationType } from "@/lib/repositories/notification.repository";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Bell, CheckSquare, Calendar, BookOpen, UserPlus,
  Megaphone, Award, Timer, Trash2, Check, Search, WifiOff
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


function NotificationCenterPage() {
  const { notifications: liveNotifs, unreadCount, isOnline, markAsRead, markAllAsRead, deleteNotification } = useNotifications();

  const [q, setQ] = useState("");
  const [filterTab, setFilterTab] = useState<"all" | "unread" | "tasks" | "study" | "calendar" | "resources" | "team" | "system">("all");

  const displayNotifications = liveNotifs;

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
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">Inbox & Alerts</div>
          <div className="flex items-center gap-2 mt-0.5">
            <h1 className="text-lg font-semibold tracking-tight text-foreground">Notification Center</h1>
            {unreadCount > 0 && (
              <Badge variant="secondary" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 text-[10.5px] px-1.5 py-0 font-medium">
                {unreadCount}
              </Badge>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isOnline && (
            <Badge variant="secondary" className="gap-1 text-[10.5px] px-2 py-0.5 bg-amber-500/10 text-amber-600 border-amber-500/20 font-medium">
              <WifiOff className="w-3 h-3" /> Offline
            </Badge>
          )}
          <Button
            size="sm"
            variant="outline"
            onClick={handleMarkAllRead}
            disabled={unreadCount === 0}
            className="h-8 text-[12px] px-2.5 gap-1.5"
          >
            <Check className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Mark All Read</span>
            <span className="sm:hidden">Read All</span>
          </Button>
        </div>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="space-y-2">
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search notifications..."
            className="pl-8 h-8 text-[12.5px] bg-muted/20"
          />
        </div>

        <div className="overflow-x-auto no-scrollbar pb-0.5">
          <Tabs value={filterTab} onValueChange={(v) => setFilterTab(v as any)} className="w-full">
            <TabsList className="h-8 p-0.5 bg-muted/40 inline-flex w-auto min-w-full sm:min-w-0">
              <TabsTrigger value="all" className="text-[11.5px] px-2.5 py-1">All</TabsTrigger>
              <TabsTrigger value="unread" className="text-[11.5px] px-2.5 py-1">Unread ({unreadCount})</TabsTrigger>
              <TabsTrigger value="tasks" className="text-[11.5px] px-2.5 py-1">Tasks</TabsTrigger>
              <TabsTrigger value="study" className="text-[11.5px] px-2.5 py-1">Study</TabsTrigger>
              <TabsTrigger value="calendar" className="text-[11.5px] px-2.5 py-1">Calendar</TabsTrigger>
              <TabsTrigger value="resources" className="text-[11.5px] px-2.5 py-1">Resources</TabsTrigger>
              <TabsTrigger value="team" className="text-[11.5px] px-2.5 py-1">Team</TabsTrigger>
              <TabsTrigger value="system" className="text-[11.5px] px-2.5 py-1">System</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </div>

      {/* Notification Cards Feed */}
      {filteredNotifications.length === 0 && displayNotifications.length === 0 ? (
        <div className="hive-card p-8 text-center text-[13px] text-muted-foreground">
          <Bell className="w-6 h-6 mx-auto mb-2 opacity-40" />
          Your notification inbox is clean and empty!
        </div>
      ) : filteredNotifications.length === 0 ? (
        <div className="hive-card p-8 text-center text-[13px] text-muted-foreground">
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
                  "flex items-center justify-between gap-2.5 px-3 py-2.5 transition-colors",
                  !notif.read ? "bg-muted/40 font-medium" : "hover:bg-muted/20 text-muted-foreground"
                )}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className={cn("w-7 h-7 rounded-md flex items-center justify-center shrink-0 border", meta.className)}>
                    <Icon className="w-3.5 h-3.5" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 truncate">
                      <span className={cn("text-[13px] truncate", !notif.read ? "text-foreground font-semibold" : "text-foreground/90")}>
                        {notif.title}
                      </span>
                      {!notif.read && (
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" title="Unread" />
                      )}
                    </div>

                    {notif.description && (
                      <p className="text-[12px] text-muted-foreground truncate leading-tight mt-0.5">
                        {notif.description}
                      </p>
                    )}

                    <div className="text-[10.5px] text-muted-foreground/75 mt-0.5">
                      {formatRelativeTime(notif.created_at)}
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
                      className="h-7 w-7 p-0 sm:w-auto sm:px-2 text-[11px] gap-1 text-muted-foreground hover:text-foreground"
                      title="Mark as read"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Read</span>
                    </Button>
                  )}

                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => deleteNotification(notif.id)}
                    className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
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
