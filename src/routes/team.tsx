import { createFileRoute, Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  useLiveSessions,
  statusMeta,
  formatDuration,
  type Member,
  type LiveStatus,
} from "@/lib/live-sessions";
import { useAuth } from "@/lib/auth";
import { useTodos } from "@/lib/todos";
import { useProjects } from "@/lib/projects";
import { networkStatusService } from "@/lib/offline/use-network-status";
import {
  getMemberSessionMs,
  getMemberCurrentTodayHours,
  formatHumanHours,
} from "@/lib/analytics-engine";
import {
  activityRepository,
  type ActivityItem,
  type ActivityType,
} from "@/lib/repositories/activity.repository";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Users,
  Search,
  WifiOff,
  Clock,
  Activity as ActivityIcon,
  BookOpen,
  Radio,
  Timer,
  Flame,
  MessagesSquare,
  Play,
  CheckCircle2,
  FolderKanban,
  ArrowRight,
  Sparkles,
  Coffee,
  Pause,
  CheckSquare,
  Calendar,
  UserPlus,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface TeamSearch {
  tab?: "presence" | "activity";
  [key: string]: unknown;
}

export const Route = createFileRoute("/team")({
  validateSearch: (search: Record<string, unknown>): TeamSearch => {
    return {
      ...search,
      tab: search.tab === "activity" ? "activity" : "presence",
    };
  },
  head: () => ({
    meta: [
      { title: "Team Hub · Roost" },
      {
        name: "description",
        content:
          "Realtime collaboration preview, active tasks, study timers, team presence, and activity feed.",
      },
    ],
  }),
  component: TeamHubPage,
});

function useTick(intervalMs = 1000) {
  const [, setT] = useState(0);
  useEffect(() => {
    const i = setInterval(() => setT((n) => n + 1), intervalMs);
    return () => clearInterval(i);
  }, [intervalMs]);
}

type FilterTab = "all" | "in_focus" | "online" | "on_break" | "offline";

function isFocusStatus(status: LiveStatus): boolean {
  return status === "studying" || status === "coding" || status === "reading";
}

function isBreakStatus(status: LiveStatus): boolean {
  return status === "break" || status === "paused";
}

function formatLastSeen(iso?: string | null): string {
  if (!iso) return "Recently";
  try {
    const d = new Date(iso);
    const now = new Date();
    const diffSec = Math.floor((now.getTime() - d.getTime()) / 1000);

    if (diffSec < 60) return "Just now";
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  } catch {
    return "Recently";
  }
}

export function TeamHubPage() {
  const search = useSearch({ from: "/team" });
  const navigate = useNavigate({ from: "/team" });
  const [activeTab, setActiveTab] = useState<"presence" | "activity">(() =>
    search.tab === "activity" ? "activity" : "presence",
  );
  const [isOnline, setIsOnline] = useState(() => networkStatusService.isOnline);

  // Synchronize internal activeTab whenever search.tab changes (e.g. redirect or URL nav)
  useEffect(() => {
    const target = search.tab === "activity" ? "activity" : "presence";
    setActiveTab(target);
  }, [search.tab]);

  const handleTabChange = (val: string) => {
    const nextTab = val === "activity" ? "activity" : "presence";
    setActiveTab(nextTab);
    void navigate({ search: (prev: Record<string, unknown>) => ({ ...prev, tab: nextTab }) });
  };

  useEffect(() => {
    const unsub = networkStatusService.subscribe(() => {
      setIsOnline(networkStatusService.isOnline);
    });
    return unsub;
  }, []);

  return (
    <div className="p-4 lg:p-6 max-w-[1400px] mx-auto space-y-6">
      {/* Header & Connectivity Status */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
            Collaborative Operating System
          </div>
          <h1 className="text-xl font-bold tracking-tight text-foreground mt-0.5">Team Hub</h1>
        </div>

        <div className="flex items-center gap-3">
          <Tabs value={activeTab} onValueChange={handleTabChange}>
            <TabsList className="h-8">
              <TabsTrigger value="presence" className="text-[12px] gap-1.5">
                <Users className="w-3.5 h-3.5" /> Presence
              </TabsTrigger>
              <TabsTrigger value="activity" className="text-[12px] gap-1.5">
                <ActivityIcon className="w-3.5 h-3.5" /> Activity Feed
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {!isOnline ? (
            <Badge
              variant="secondary"
              className="gap-1.5 text-[11px] bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20 font-medium py-1 px-2.5"
            >
              <WifiOff className="w-3.5 h-3.5" /> Offline
            </Badge>
          ) : (
            <Badge
              variant="secondary"
              className="gap-1.5 text-[11px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 font-medium py-1 px-2.5"
            >
              <Radio className="w-3.5 h-3.5 text-emerald-500 animate-pulse" /> Live
            </Badge>
          )}
        </div>
      </div>

      {activeTab === "presence" ? (
        <PresenceSection isOnline={isOnline} />
      ) : (
        <ActivityFeedSection isOnline={isOnline} />
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Presence Section
// ─────────────────────────────────────────────────────────────────────────────

function PresenceSection({ isOnline }: { isOnline: boolean }) {
  useTick(1000);
  const { members, me, ready, teamStreak, startTimer } = useLiveSessions();
  const { user } = useAuth();
  const { todos, group: groupTodos } = useTodos();
  const { projects } = useProjects();
  const navigate = useNavigate();

  const [q, setQ] = useState("");
  const [filterTab, setFilterTab] = useState<FilterTab>("all");

  const now = Date.now();
  const myUserId = user?.id || "";

  const memberViewModels = useMemo(() => {
    return members.map((m) => {
      const isMe = m.user_id === myUserId;
      const sessionMs = getMemberSessionMs(m, now, myUserId);
      const todayHours = getMemberCurrentTodayHours(m, now, myUserId);

      const memberActiveTasks = isMe
        ? todos.filter((t) => t.status !== "done")
        : groupTodos.filter(
            (t) =>
              t.status !== "done" &&
              (t.assignees?.includes(m.user_id) || t.creator_id === m.user_id),
          );

      const memberCompletedTasksCount = isMe
        ? todos.filter((t) => t.status === "done").length
        : groupTodos.filter(
            (t) =>
              t.status === "done" &&
              (t.assignees?.includes(m.user_id) || t.creator_id === m.user_id),
          ).length;

      const memberProjects = projects.filter(
        (p) => p.created_by === m.user_id || p.members?.includes(m.user_id),
      );

      return {
        ...m,
        isMe,
        sessionMs,
        todayHours,
        activeTasks: memberActiveTasks,
        completedTasksCount: memberCompletedTasksCount,
        projects: memberProjects,
      };
    });
  }, [members, myUserId, now, todos, groupTodos, projects]);

  const filteredMembers = useMemo(() => {
    return memberViewModels
      .filter((m) => {
        if (filterTab === "in_focus" && !isFocusStatus(m.status)) return false;
        if (filterTab === "online" && m.status !== "online") return false;
        if (filterTab === "on_break" && !isBreakStatus(m.status)) return false;
        if (filterTab === "offline" && m.status !== "offline") return false;

        if (q.trim()) {
          const query = q.toLowerCase();
          const matchName = m.name.toLowerCase().includes(query);
          const matchDept = (m.department || "").toLowerCase().includes(query);
          const matchSubject = (m.subject || "").toLowerCase().includes(query);
          const matchTask = m.activeTasks.some((t) => t.title.toLowerCase().includes(query));
          const matchProject = m.projects.some((p) => p.title.toLowerCase().includes(query));
          return matchName || matchDept || matchSubject || matchTask || matchProject;
        }

        return true;
      })
      .sort((a, b) => {
        if (a.isMe && !b.isMe) return -1;
        if (!a.isMe && b.isMe) return 1;

        const statusWeight: Record<LiveStatus, number> = {
          studying: 5,
          coding: 5,
          reading: 5,
          break: 4,
          paused: 4,
          online: 3,
          offline: 1,
        };
        const diff = (statusWeight[b.status] || 0) - (statusWeight[a.status] || 0);
        if (diff !== 0) return diff;

        return a.name.localeCompare(b.name);
      });
  }, [memberViewModels, filterTab, q]);

  const totalCount = members.length;
  const inFocusCount = members.filter((m) => isFocusStatus(m.status)).length;
  const onlineCount = members.filter((m) => m.status === "online").length;
  const onBreakCount = members.filter((m) => isBreakStatus(m.status)).length;
  const offlineCount = members.filter((m) => m.status === "offline").length;

  const totalWorkspaceTodayHours = useMemo(() => {
    return memberViewModels.reduce((acc, m) => acc + m.todayHours, 0);
  }, [memberViewModels]);

  const handleFocusTogether = async (member: Member) => {
    if (!member.subject || member.subject === "—") {
      navigate({ to: "/timer" });
      return;
    }
    try {
      await startTimer(member.subject);
      toast.success(`Started focus session with ${member.name} on "${member.subject}"`);
      navigate({ to: "/timer" });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to start focus session");
    }
  };

  return (
    <div className="space-y-6">
      {/* Streak callout if active */}
      {teamStreak > 0 && (
        <div className="flex items-center gap-2 p-2.5 rounded-lg border border-amber-500/20 bg-amber-500/5">
          <Flame className="w-4 h-4 fill-amber-500 text-amber-500" />
          <span className="text-[12.5px] font-semibold text-amber-600 dark:text-amber-400">
            {teamStreak}-day team streak! The workspace is actively building collective focus
            momentum.
          </span>
        </div>
      )}

      {/* Summary Metrics Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="hive-card p-3.5 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-muted-foreground font-medium">Workspace Members</div>
            <div className="text-lg font-bold text-foreground mt-0.5">{totalCount}</div>
          </div>
          <Users className="w-5 h-5 text-muted-foreground/40" />
        </div>

        <div className="hive-card p-3.5 flex items-center justify-between border-primary/25 bg-primary/5">
          <div>
            <div className="text-[11px] text-primary font-medium">In Deep Focus</div>
            <div className="text-lg font-bold text-primary mt-0.5">{inFocusCount}</div>
          </div>
          <Timer className="w-5 h-5 text-primary/60 animate-pulse" />
        </div>

        <div className="hive-card p-3.5 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
              Online Available
            </div>
            <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
              {onlineCount}
            </div>
          </div>
          <ActivityIcon className="w-5 h-5 text-emerald-500/40" />
        </div>

        <div className="hive-card p-3.5 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-muted-foreground font-medium">Team Focus Today</div>
            <div className="text-lg font-bold text-foreground mt-0.5">
              {formatHumanHours(totalWorkspaceTodayHours)}
            </div>
          </div>
          <Sparkles className="w-5 h-5 text-amber-500/40" />
        </div>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="flex flex-col md:flex-row gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name, subject, active task, or project..."
            className="pl-9 h-9 text-[13px] bg-card border-border/70"
          />
        </div>

        <Tabs value={filterTab} onValueChange={(v) => setFilterTab(v as FilterTab)}>
          <TabsList className="h-9 bg-muted/60 p-1">
            <TabsTrigger value="all" className="text-[12px]">
              All ({totalCount})
            </TabsTrigger>
            <TabsTrigger value="in_focus" className="text-[12px]">
              In Focus ({inFocusCount})
            </TabsTrigger>
            <TabsTrigger value="online" className="text-[12px]">
              Online ({onlineCount})
            </TabsTrigger>
            <TabsTrigger value="on_break" className="text-[12px]">
              On Break ({onBreakCount})
            </TabsTrigger>
            <TabsTrigger value="offline" className="text-[12px]">
              Offline ({offlineCount})
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* Loading Skeleton */}
      {!ready ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="hive-card p-5 space-y-4 animate-pulse">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-muted" />
                <div className="space-y-1.5 flex-1">
                  <div className="h-4 w-32 bg-muted rounded" />
                  <div className="h-3 w-20 bg-muted rounded" />
                </div>
              </div>
              <div className="h-16 bg-muted/60 rounded-lg" />
              <div className="h-12 bg-muted/40 rounded-lg" />
            </div>
          ))}
        </div>
      ) : filteredMembers.length === 0 ? (
        <div className="hive-card p-12 text-center space-y-3">
          <Users className="w-8 h-8 mx-auto text-muted-foreground/40" />
          <div className="text-[14px] font-semibold text-foreground">
            {q ? "No team members matched your search" : "No collaborators found in this filter"}
          </div>
          <p className="text-[12px] text-muted-foreground max-w-md mx-auto">
            {q
              ? "Try adjusting your search query or clear filters to see more team members."
              : "When colleagues join the workspace and begin studying, their presence and live activity will appear here."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredMembers.map((member) => {
            const meta = statusMeta[member.status] || statusMeta.offline;
            const inFocus = isFocusStatus(member.status);
            const onBreak = isBreakStatus(member.status);

            return (
              <div
                key={member.user_id}
                className={cn(
                  "hive-card p-4 flex flex-col justify-between transition-all hover:border-primary/40 relative group",
                  member.isMe && "ring-1 ring-primary/40 bg-primary/[0.02]",
                  inFocus && "border-primary/30",
                )}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="relative shrink-0">
                        <Avatar className="w-11 h-11 border border-border">
                          {member.avatar_url && (
                            <AvatarImage src={member.avatar_url} alt={member.name} />
                          )}
                          <AvatarFallback
                            className="text-[12px] font-bold"
                            style={{ backgroundColor: member.color, color: "#fff" }}
                          >
                            {member.initials}
                          </AvatarFallback>
                        </Avatar>
                        <span
                          className={cn(
                            "absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full border-2 border-card",
                            member.status === "studying" && "bg-blue-500 animate-pulse",
                            member.status === "coding" && "bg-purple-500 animate-pulse",
                            member.status === "reading" && "bg-amber-500 animate-pulse",
                            member.status === "break" && "bg-orange-400",
                            member.status === "paused" && "bg-slate-400",
                            member.status === "online" && "bg-emerald-500",
                            member.status === "offline" && "bg-zinc-400",
                          )}
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[13.5px] font-bold text-foreground truncate">
                            {member.name}
                          </span>
                          {member.isMe && (
                            <Badge
                              variant="outline"
                              className="text-[9.5px] px-1.5 py-0 border-primary/40 text-primary font-semibold"
                            >
                              You
                            </Badge>
                          )}
                        </div>
                        <div className="text-[11.5px] text-muted-foreground truncate">
                          {member.department || "Academic Scholar"}
                        </div>
                      </div>
                    </div>

                    <Badge
                      variant="secondary"
                      className={cn(
                        "text-[10px] px-2 py-0.5 font-medium shrink-0 flex items-center gap-1",
                        inFocus && "bg-primary/10 text-primary border-primary/20",
                        onBreak && "bg-amber-500/10 text-amber-600 border-amber-500/20",
                        member.status === "online" &&
                          "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
                        member.status === "offline" && "bg-muted text-muted-foreground",
                      )}
                    >
                      {inFocus && <Timer className="w-2.5 h-2.5 animate-pulse" />}
                      {onBreak && <Coffee className="w-2.5 h-2.5" />}
                      <span>{meta.label}</span>
                    </Badge>
                  </div>

                  {inFocus ? (
                    <div className="p-2.5 rounded-lg bg-primary/5 border border-primary/15 space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-muted-foreground flex items-center gap-1">
                          <BookOpen className="w-3 h-3 text-primary" /> Active Subject
                        </span>
                        <span className="font-mono text-primary font-semibold">
                          {formatDuration(member.sessionMs)}
                        </span>
                      </div>
                      <div className="text-[12.5px] font-semibold text-foreground truncate">
                        {member.subject || "Independent Focus"}
                      </div>
                    </div>
                  ) : onBreak ? (
                    <div className="p-2.5 rounded-lg bg-amber-500/5 border border-amber-500/15 space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-muted-foreground flex items-center gap-1">
                          <Coffee className="w-3 h-3 text-amber-500" /> Taking a Break
                        </span>
                        <span className="font-mono text-amber-600 font-medium">
                          {formatDuration(member.sessionMs)}
                        </span>
                      </div>
                      <div className="text-[12px] text-muted-foreground truncate">
                        Recharging focus energy
                      </div>
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-lg bg-muted/30 border border-border/50 text-[11.5px] text-muted-foreground flex items-center justify-between">
                      <span>Last Seen</span>
                      <span className="font-medium text-foreground">
                        {member.status === "online"
                          ? "Active Now"
                          : formatLastSeen(member.updated_at)}
                      </span>
                    </div>
                  )}

                  <div className="space-y-1.5 pt-1">
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold flex items-center justify-between">
                      <span>Active Tasks ({member.activeTasks.length})</span>
                      {member.completedTasksCount > 0 && (
                        <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-0.5">
                          <CheckCircle2 className="w-2.5 h-2.5" />
                          {member.completedTasksCount} done
                        </span>
                      )}
                    </div>
                    {member.activeTasks.length === 0 ? (
                      <div className="text-[11.5px] text-muted-foreground/75 italic">
                        No pending tasks assigned
                      </div>
                    ) : (
                      <div className="space-y-1">
                        {member.activeTasks.slice(0, 2).map((t) => (
                          <div
                            key={t.id}
                            className="text-[11.5px] text-foreground bg-muted/40 px-2 py-1 rounded flex items-center justify-between gap-2"
                          >
                            <span className="truncate">{t.title}</span>
                            <span className="text-[9.5px] uppercase font-semibold text-muted-foreground shrink-0">
                              {t.priority}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-3 mt-3 border-t flex items-center justify-between gap-2">
                  <div className="text-[11px] text-muted-foreground">
                    Today:{" "}
                    <span className="font-semibold text-foreground">
                      {formatHumanHours(member.todayHours)}
                    </span>
                  </div>

                  {!member.isMe && inFocus && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleFocusTogether(member)}
                      className="h-7 text-[11px] gap-1 px-2 border-primary/30 text-primary hover:bg-primary/10"
                    >
                      <Play className="w-2.5 h-2.5 fill-primary" /> Focus Together
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Activity Feed Section (Guarded Realtime Subscription)
// ─────────────────────────────────────────────────────────────────────────────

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

function getActivityBadge(type: ActivityType) {
  if (type.startsWith("study_session")) {
    return {
      label: "Study",
      icon: ActivityIcon,
      className: "bg-blue-500/10 text-blue-600 border-blue-500/20",
    };
  }
  if (type.startsWith("task")) {
    return {
      label: "Task",
      icon: CheckSquare,
      className: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
    };
  }
  if (type.startsWith("calendar_event")) {
    return {
      label: "Calendar",
      icon: Calendar,
      className: "bg-purple-500/10 text-purple-600 border-purple-500/20",
    };
  }
  if (type.startsWith("resource")) {
    return {
      label: "Resource",
      icon: BookOpen,
      className: "bg-amber-500/10 text-amber-600 border-amber-500/20",
    };
  }
  if (type.startsWith("member")) {
    return {
      label: "Member",
      icon: UserPlus,
      className: "bg-indigo-500/10 text-indigo-600 border-indigo-500/20",
    };
  }
  return { label: "Activity", icon: ActivityIcon, className: "bg-muted text-muted-foreground" };
}

function ActivityFeedSection({ isOnline }: { isOnline: boolean }) {
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [limit, setLimit] = useState(50);
  const [hasMore, setHasMore] = useState(true);
  const [q, setQ] = useState("");
  const [filterTab, setFilterTab] = useState<
    "all" | "study" | "tasks" | "calendar" | "resources" | "members"
  >("all");

  // Initial Load & Incremental Limit Changes
  useEffect(() => {
    let isMounted = true;
    setLoading(true);

    activityRepository.getAll(limit, 0).then((items) => {
      if (isMounted) {
        // Guarantee uniqueness of activities by id
        const actMap = new Map<string, ActivityItem>();
        for (const it of items) actMap.set(it.id, it);
        setActivities(Array.from(actMap.values()));
        setHasMore(items.length >= limit);
        setLoading(false);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [limit, isOnline]);

  // Realtime Online Subscription (Guarded to this section only)
  useEffect(() => {
    if (!isOnline) return;

    const unsubscribe = activityRepository.subscribeRealtime((newAct) => {
      setActivities((prev) => {
        if (prev.some((a) => a.id === newAct.id)) return prev;
        return [newAct, ...prev];
      });
    });

    return () => {
      unsubscribe();
    };
  }, [isOnline]);

  const filteredActivities = useMemo(() => {
    return activities.filter((act) => {
      if (filterTab === "study" && !act.type.startsWith("study_session")) return false;
      if (filterTab === "tasks" && !act.type.startsWith("task")) return false;
      if (filterTab === "calendar" && !act.type.startsWith("calendar_event")) return false;
      if (filterTab === "resources" && !act.type.startsWith("resource")) return false;
      if (filterTab === "members" && !act.type.startsWith("member")) return false;

      if (q && !`${act.user_name} ${act.description}`.toLowerCase().includes(q.toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [activities, filterTab, q]);

  return (
    <div className="space-y-4">
      {/* Filter Tabs & Search Bar */}
      <div className="flex flex-col md:flex-row gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search activity by user name or description..."
            className="pl-8 h-8 text-[12.5px]"
          />
        </div>

        <Tabs value={filterTab} onValueChange={(v: string) => setFilterTab(v as typeof filterTab)}>
          <TabsList className="h-8">
            <TabsTrigger value="all" className="text-[12px]">
              All
            </TabsTrigger>
            <TabsTrigger value="study" className="text-[12px]">
              Study
            </TabsTrigger>
            <TabsTrigger value="tasks" className="text-[12px]">
              Tasks
            </TabsTrigger>
            <TabsTrigger value="calendar" className="text-[12px]">
              Calendar
            </TabsTrigger>
            <TabsTrigger value="resources" className="text-[12px]">
              Resources
            </TabsTrigger>
            <TabsTrigger value="members" className="text-[12px]">
              Members
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {loading ? (
        <div className="hive-card p-4 space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex items-center gap-3 animate-pulse py-2">
              <div className="w-9 h-9 rounded-full bg-muted shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3.5 bg-muted rounded w-1/3" />
                <div className="h-3 bg-muted rounded w-2/3" />
              </div>
            </div>
          ))}
        </div>
      ) : activities.length === 0 ? (
        <div className="hive-card p-10 text-center text-[13px] text-muted-foreground">
          <ActivityIcon className="w-6 h-6 mx-auto mb-2 opacity-40" />
          No activity recorded yet in this workspace.
        </div>
      ) : filteredActivities.length === 0 ? (
        <div className="hive-card p-10 text-center text-[13px] text-muted-foreground">
          <Search className="w-5 h-5 mx-auto mb-2 opacity-40" />
          No activity matches your search or selected filter.
        </div>
      ) : (
        <div className="space-y-3">
          <div className="hive-card divide-y overflow-hidden">
            {filteredActivities.map((act) => {
              const badge = getActivityBadge(act.type);
              const BadgeIcon = badge.icon;
              const initials = act.user_name ? act.user_name.slice(0, 2).toUpperCase() : "U";

              return (
                <div
                  key={act.id}
                  className="flex items-start gap-3 p-3.5 hover:bg-muted/20 transition-colors"
                >
                  <Avatar className="w-9 h-9 shrink-0 border border-border">
                    {act.user_avatar && <AvatarImage src={act.user_avatar} alt={act.user_name} />}
                    <AvatarFallback className="text-[11px] font-semibold bg-muted text-muted-foreground">
                      {initials}
                    </AvatarFallback>
                  </Avatar>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <span className="text-[13px] font-semibold text-foreground">
                          {act.user_name}
                        </span>

                        <Badge
                          variant="secondary"
                          className={cn(
                            "gap-1 text-[9.5px] px-1.5 py-0 font-normal",
                            badge.className,
                          )}
                        >
                          <BadgeIcon className="w-2.5 h-2.5" />
                          {badge.label}
                        </Badge>
                      </div>

                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        {formatRelativeTime(act.created_at)}
                      </span>
                    </div>

                    <p className="text-[12.5px] text-foreground/90 leading-snug">
                      {act.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {hasMore && (
            <div className="text-center pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setLimit((l) => l + 50)}
                className="h-8 text-[12px]"
              >
                Load More Activities
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
