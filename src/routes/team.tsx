import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useLiveSessions, statusMeta, formatDuration, type Member, type LiveStatus } from "@/lib/live-sessions";
import { useAuth } from "@/lib/auth";
import { useTodos } from "@/lib/todos";
import { useProjects } from "@/lib/projects";
import { networkStatusService } from "@/lib/offline/use-network-status";
import { getMemberSessionMs, getMemberCurrentTodayHours, formatHumanHours } from "@/lib/analytics-engine";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Users, Search, WifiOff, Clock, Activity, BookOpen, Radio,
  Timer, Flame, MessagesSquare, Play, CheckCircle2,
  FolderKanban, ArrowRight, Sparkles, Coffee, Pause
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export const Route = createFileRoute("/team")({
  head: () => ({
    meta: [
      { title: "Team Work Preview · Roost" },
      { name: "description", content: "Realtime collaboration preview, active tasks, study timers, and team presence." },
    ],
  }),
  component: TeamWorkPreviewPage,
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

export function TeamWorkPreviewPage() {
  useTick(1000);
  const { members, me, ready, teamStreak, startTimer } = useLiveSessions();
  const { user } = useAuth();
  const { todos, group: groupTodos } = useTodos();
  const { projects } = useProjects();
  const navigate = useNavigate();

  const [q, setQ] = useState("");
  const [filterTab, setFilterTab] = useState<FilterTab>("all");
  const [isOnline, setIsOnline] = useState(() => networkStatusService.isOnline);

  useEffect(() => {
    const unsub = networkStatusService.subscribe(() => {
      setIsOnline(networkStatusService.isOnline);
    });
    return unsub;
  }, []);

  const now = Date.now();
  const myUserId = user?.id || "";

  // Aggregate member work view models with authoritative tasks & projects
  const memberViewModels = useMemo(() => {
    return members.map((m) => {
      const isMe = m.user_id === myUserId;
      const sessionMs = getMemberSessionMs(m, now, myUserId);
      const todayHours = getMemberCurrentTodayHours(m, now, myUserId);

      // Legitimate task visibility: group tasks assigned to or created by member (+ personal tasks if viewing own card)
      const memberActiveTasks = isMe
        ? todos.filter((t) => t.status !== "done")
        : groupTodos.filter(
            (t) =>
              t.status !== "done" &&
              (t.assignees?.includes(m.user_id) || t.creator_id === m.user_id)
          );

      const memberCompletedTasksCount = isMe
        ? todos.filter((t) => t.status === "done").length
        : groupTodos.filter(
            (t) =>
              t.status === "done" &&
              (t.assignees?.includes(m.user_id) || t.creator_id === m.user_id)
          ).length;

      // Legitimate project visibility: shared projects where member is collaborator
      const memberProjects = projects.filter(
        (p) => p.created_by === m.user_id || p.members?.includes(m.user_id)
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

  // Filter & Search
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
        // Priority 1: Current user on top if present
        if (a.isMe && !b.isMe) return -1;
        if (!a.isMe && b.isMe) return 1;

        // Priority 2: In focus > On break > Online > Offline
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

        // Priority 3: Alphabetical by name
        return a.name.localeCompare(b.name);
      });
  }, [memberViewModels, filterTab, q]);

  // Workspace-wide Metrics
  const totalCount = members.length;
  const inFocusCount = members.filter((m) => isFocusStatus(m.status)).length;
  const onlineCount = members.filter((m) => m.status === "online").length;
  const onBreakCount = members.filter((m) => isBreakStatus(m.status)).length;
  const offlineCount = members.filter((m) => m.status === "offline").length;

  const totalWorkspaceTodayHours = useMemo(() => {
    return memberViewModels.reduce((acc, m) => acc + m.todayHours, 0);
  }, [memberViewModels]);

  // Action: Focus Together with teammate
  const handleFocusTogether = async (member: Member) => {
    if (!member.subject || member.subject === "—") {
      navigate({ to: "/timer" });
      return;
    }
    try {
      await startTimer(member.subject);
      toast.success(`Started focus session with ${member.name} on "${member.subject}"`);
      navigate({ to: "/timer" });
    } catch (err: any) {
      toast.error(err?.message || "Failed to start focus session");
    }
  };

  return (
    <div className="p-4 lg:p-6 max-w-[1400px] mx-auto space-y-6">
      {/* Header & Connectivity Status */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
            Collaborative Operating System
          </div>
          <h1 className="text-xl font-bold tracking-tight text-foreground mt-0.5 flex items-center gap-2">
            Team Work Preview
            {teamStreak > 0 && (
              <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-amber-500 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/20">
                <Flame className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                {teamStreak}d team streak
              </span>
            )}
          </h1>
        </div>

        {!isOnline ? (
          <Badge
            variant="secondary"
            className="gap-1.5 text-[11px] bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20 font-medium self-start sm:self-auto py-1 px-2.5"
          >
            <WifiOff className="w-3.5 h-3.5" />
            Offline Mode — Showing Cached Roster
          </Badge>
        ) : (
          <Badge
            variant="secondary"
            className="gap-1.5 text-[11px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 font-medium self-start sm:self-auto py-1 px-2.5"
          >
            <Radio className="w-3.5 h-3.5 text-emerald-500 animate-pulse" />
            Realtime Workspace Connected
          </Badge>
        )}
      </div>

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
            <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">Online Available</div>
            <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">{onlineCount}</div>
          </div>
          <Activity className="w-5 h-5 text-emerald-500/40" />
        </div>

        <div className="hive-card p-3.5 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-muted-foreground font-medium">Team Focus Today</div>
            <div className="text-lg font-bold text-foreground mt-0.5">{formatHumanHours(totalWorkspaceTodayHours)}</div>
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
            <TabsTrigger value="all" className="text-[12px]">All ({totalCount})</TabsTrigger>
            <TabsTrigger value="in_focus" className="text-[12px]">In Focus ({inFocusCount})</TabsTrigger>
            <TabsTrigger value="online" className="text-[12px]">Online ({onlineCount})</TabsTrigger>
            <TabsTrigger value="on_break" className="text-[12px]">On Break ({onBreakCount})</TabsTrigger>
            <TabsTrigger value="offline" className="text-[12px]">Offline ({offlineCount})</TabsTrigger>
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
        /* Empty / No Results State */
        <div className="hive-card p-12 text-center space-y-3">
          <Users className="w-8 h-8 mx-auto text-muted-foreground/40" />
          <div className="text-[14px] font-semibold text-foreground">
            {q ? "No team members matched your search" : "No collaborators found in this filter"}
          </div>
          <p className="text-[12px] text-muted-foreground max-w-md mx-auto">
            {q
              ? "Try adjusting your search query or switching the status filter tab above."
              : "Roost is designed for 2–5 student study groups. As classmates sign in and join your workspace, their live focus state and tasks will appear here automatically."}
          </p>
          {q && (
            <Button variant="secondary" size="sm" onClick={() => { setQ(""); setFilterTab("all"); }}>
              Clear Search
            </Button>
          )}
        </div>
      ) : (
        /* Team Member Cards Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredMembers.map((member) => {
            const meta = statusMeta[member.status] || statusMeta.offline;
            const inFocus = isFocusStatus(member.status);
            const onBreak = isBreakStatus(member.status);

            return (
              <div
                key={member.user_id}
                className={cn(
                  "hive-card p-4 sm:p-5 flex flex-col justify-between space-y-4 transition-all relative overflow-hidden",
                  inFocus && "border-primary/30 ring-1 ring-primary/10 shadow-sm",
                  member.isMe && "bg-card/90"
                )}
              >
                {/* Header: Avatar, Name, Status Pill */}
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="relative shrink-0">
                        <Avatar className="w-11 h-11 border border-border/80">
                          {member.avatar_url && <AvatarImage src={member.avatar_url} alt={member.name} />}
                          <AvatarFallback
                            className="text-[12px] font-bold text-white"
                            style={{ backgroundColor: member.color || "#2997FF" }}
                          >
                            {member.initials}
                          </AvatarFallback>
                        </Avatar>
                        <span
                          className={cn(
                            "absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-background",
                            inFocus && "bg-blue-500 ring-2 ring-blue-500/30 animate-pulse",
                            onBreak && "bg-amber-500",
                            member.status === "online" && "bg-emerald-500",
                            member.status === "offline" && "bg-slate-400 dark:bg-slate-600"
                          )}
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <h3 className="text-[14px] font-semibold text-foreground truncate">
                            {member.name}
                          </h3>
                          {member.isMe && (
                            <span className="text-[10px] uppercase font-bold px-1.5 py-0.2 rounded bg-primary/15 text-primary border border-primary/25">
                              You
                            </span>
                          )}
                        </div>
                        <div className="text-[11.5px] text-muted-foreground truncate mt-0.5">
                          {member.department || "Academic Workspace Member"}
                        </div>
                      </div>
                    </div>

                    {/* Status Badge */}
                    <Badge
                      variant="secondary"
                      className={cn(
                        "shrink-0 text-[10.5px] font-medium gap-1 py-0.5 px-2",
                        inFocus && "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20",
                        onBreak && "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20",
                        member.status === "online" && "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
                        member.status === "offline" && "bg-muted text-muted-foreground border-border"
                      )}
                    >
                      {inFocus && <Timer className="w-3 h-3 animate-spin text-blue-500" />}
                      {onBreak && <Coffee className="w-3 h-3 text-amber-500" />}
                      {member.status === "online" && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />}
                      {member.status === "offline" && <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />}
                      {meta.label}
                    </Badge>
                  </div>

                  {/* Live Study Session Card */}
                  {inFocus ? (
                    <div className="rounded-lg p-3 bg-blue-500/5 border border-blue-500/20 space-y-2">
                      <div className="flex items-center justify-between text-[11.5px]">
                        <span className="text-blue-600 dark:text-blue-400 font-semibold flex items-center gap-1.5">
                          <BookOpen className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{member.subject || "Active Study Session"}</span>
                        </span>
                        <span className="font-mono font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                          {formatDuration(member.sessionMs)}
                        </span>
                      </div>
                    </div>
                  ) : onBreak ? (
                    <div className="rounded-lg p-3 bg-amber-500/5 border border-amber-500/20 space-y-1 text-[11.5px]">
                      <div className="flex items-center justify-between text-amber-600 dark:text-amber-400 font-medium">
                        <span className="flex items-center gap-1.5">
                          <Pause className="w-3.5 h-3.5 shrink-0" />
                          <span>Taking a quick break ({member.subject || "Paused"})</span>
                        </span>
                        <span className="font-mono font-semibold tabular-nums">
                          {formatDuration(member.sessionMs)}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="text-[11.5px] text-muted-foreground flex items-center gap-1.5 py-1">
                      <Clock className="w-3.5 h-3.5 shrink-0 opacity-70" />
                      <span>Last active: {formatLastSeen(member.updated_at)}</span>
                    </div>
                  )}

                  {/* Today's Focus & Streak Metrics */}
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div className="p-2 rounded-md bg-muted/40 border border-border/40">
                      <div className="text-[10px] text-muted-foreground uppercase tracking-wider font-semibold">Today's Focus</div>
                      <div className="text-[13px] font-bold text-foreground mt-0.5">
                        {formatHumanHours(member.todayHours)}
                      </div>
                    </div>

                    <div className="p-2 rounded-md bg-muted/40 border border-border/40">
                      <div className="text-[10px] text-muted-foreground uppercase tracking-wider font-semibold">Study Streak</div>
                      <div className="text-[13px] font-bold text-foreground mt-0.5 flex items-center gap-1">
                        <Flame className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                        <span>{member.streak} {member.streak === 1 ? "day" : "days"}</span>
                      </div>
                    </div>
                  </div>

                  {/* Active Work & Assigned Tasks Preview */}
                  <div className="space-y-1.5 pt-2 border-t border-border/60">
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span className="font-semibold uppercase tracking-wider text-[10px]">
                        Active Tasks ({member.activeTasks.length})
                      </span>
                      {member.completedTasksCount > 0 && (
                        <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                          {member.completedTasksCount} completed
                        </span>
                      )}
                    </div>

                    {member.activeTasks.length === 0 ? (
                      <div className="text-[11.5px] text-muted-foreground/70 italic py-0.5">
                        No pending tasks assigned
                      </div>
                    ) : (
                      <div className="space-y-1 max-h-24 overflow-y-auto">
                        {member.activeTasks.slice(0, 2).map((task) => (
                          <div
                            key={task.id}
                            className="flex items-center gap-2 text-[12px] text-foreground bg-muted/30 px-2 py-1 rounded border border-border/30"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
                            <span className="truncate flex-1 font-medium">{task.title}</span>
                            {task.priority === "high" && (
                              <span className="text-[9px] font-bold text-destructive px-1 rounded bg-destructive/10">
                                HIGH
                              </span>
                            )}
                          </div>
                        ))}
                        {member.activeTasks.length > 2 && (
                          <div className="text-[10.5px] text-primary font-medium pt-0.5">
                            +{member.activeTasks.length - 2} more active {member.activeTasks.length - 2 === 1 ? "task" : "tasks"}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Collaborative Projects Tags */}
                  {member.projects.length > 0 && (
                    <div className="space-y-1 pt-1">
                      <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
                        Shared Projects
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {member.projects.slice(0, 2).map((proj) => (
                          <span
                            key={proj.id}
                            className="inline-flex items-center gap-1 text-[10.5px] font-medium px-2 py-0.5 rounded-full bg-muted text-foreground border border-border/60"
                          >
                            <FolderKanban className="w-3 h-3 text-primary/70 shrink-0" />
                            <span className="truncate max-w-[120px]">{proj.title}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Collaborative Action Buttons */}
                <div className="pt-3 border-t border-border/60 flex items-center gap-2">
                  {!member.isMe && inFocus && (
                    <Button
                      size="sm"
                      variant="default"
                      className="h-8 text-[12px] flex-1 gap-1.5 font-medium bg-primary text-primary-foreground hover:bg-primary/90"
                      onClick={() => handleFocusTogether(member)}
                    >
                      <Play className="w-3 h-3 fill-current" />
                      Focus Together
                    </Button>
                  )}

                  {!member.isMe && !inFocus && (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-8 text-[12px] flex-1 gap-1.5 font-medium"
                      onClick={() => navigate({ to: "/chat" })}
                    >
                      <MessagesSquare className="w-3.5 h-3.5" />
                      Message
                    </Button>
                  )}

                  {member.isMe && (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-8 text-[12px] flex-1 gap-1.5 font-medium"
                      onClick={() => navigate({ to: "/timer" })}
                    >
                      <Timer className="w-3.5 h-3.5" />
                      Open My Timer
                    </Button>
                  )}

                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 text-[12px] px-2.5 text-muted-foreground hover:text-foreground"
                    title="View Activity Feed"
                    onClick={() => navigate({ to: "/activity" })}
                  >
                    <Activity className="w-3.5 h-3.5" />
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
