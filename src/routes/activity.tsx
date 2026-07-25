import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { activityRepository, type ActivityItem, type ActivityType } from "@/lib/repositories/activity.repository";
import { useNetworkStatus } from "@/lib/offline";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Activity as ActivityIcon, Search, WifiOff, Clock, User, CheckSquare,
  Calendar, BookOpen, UserPlus, UserMinus, Play, CheckCircle2, Radio
} from "lucide-react";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/activity")({
  head: () => ({
    meta: [
      { title: "Team Activity Feed · Roost" },
      { name: "description", content: "Chronological live activity feed of team members, study sessions, tasks, and resources." },
    ],
  }),
  component: ActivityFeedPage,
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

function getActivityBadge(type: ActivityType) {
  if (type.startsWith("study_session")) {
    return { label: "Study", icon: ActivityIcon, className: "bg-blue-500/10 text-blue-600 border-blue-500/20" };
  }
  if (type.startsWith("task")) {
    return { label: "Task", icon: CheckSquare, className: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20" };
  }
  if (type.startsWith("calendar_event")) {
    return { label: "Calendar", icon: Calendar, className: "bg-purple-500/10 text-purple-600 border-purple-500/20" };
  }
  if (type.startsWith("resource")) {
    return { label: "Resource", icon: BookOpen, className: "bg-amber-500/10 text-amber-600 border-amber-500/20" };
  }
  if (type.startsWith("member")) {
    return { label: "Member", icon: UserPlus, className: "bg-indigo-500/10 text-indigo-600 border-indigo-500/20" };
  }
  return { label: "Activity", icon: ActivityIcon, className: "bg-muted text-muted-foreground" };
}

function ActivityFeedPage() {
  const { isOnline, isOffline } = useNetworkStatus();
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [limit, setLimit] = useState(50);
  const [hasMore, setHasMore] = useState(true);
  const [q, setQ] = useState("");
  const [filterTab, setFilterTab] = useState<"all" | "study" | "tasks" | "calendar" | "resources" | "members">("all");

  // Initial Load & Incremental Limit Changes
  useEffect(() => {
    let isMounted = true;
    setLoading(true);

    activityRepository.getAll(limit, 0).then((items) => {
      if (isMounted) {
        setActivities(items);
        setHasMore(items.length >= limit);
        setLoading(false);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [limit, isOnline]);

  // Realtime Online Subscription
  useEffect(() => {
    if (!isOnline) return;

    const unsubscribe = activityRepository.subscribeRealtime((newAct) => {
      setActivities((prev) => {
        // Prepend without duplicates
        if (prev.some((a) => a.id === newAct.id)) return prev;
        return [newAct, ...prev];
      });
    });

    return unsubscribe;
  }, [isOnline]);

  // Filter & Search Logic
  const filteredActivities = useMemo(() => {
    return activities.filter((act) => {
      // Tab Filtering
      if (filterTab === "study" && !act.type.startsWith("study_session")) return false;
      if (filterTab === "tasks" && !act.type.startsWith("task")) return false;
      if (filterTab === "calendar" && !act.type.startsWith("calendar_event")) return false;
      if (filterTab === "resources" && !act.type.startsWith("resource")) return false;
      if (filterTab === "members" && !act.type.startsWith("member")) return false;

      // Search Filtering
      if (q && !`${act.user_name} ${act.description}`.toLowerCase().includes(q.toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [activities, filterTab, q]);

  return (
    <div className="p-4 lg:p-6 max-w-[1400px] mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Collaboration</div>
          <h1 className="text-lg font-semibold tracking-tight mt-0.5">Team Activity Feed</h1>
        </div>

        {isOffline ? (
          <Badge variant="secondary" className="gap-1.5 text-[11px] bg-amber-500/10 text-amber-600 border-amber-500/20 font-medium self-start sm:self-auto">
            <WifiOff className="w-3.5 h-3.5" /> Offline - displaying cached activity
          </Badge>
        ) : (
          <Badge variant="secondary" className="gap-1.5 text-[11px] bg-emerald-500/10 text-emerald-600 border-emerald-500/20 font-medium self-start sm:self-auto">
            <Radio className="w-3.5 h-3.5 animate-pulse text-emerald-500" /> Live Stream Connected
          </Badge>
        )}
      </div>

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

        <Tabs value={filterTab} onValueChange={(v) => setFilterTab(v as any)}>
          <TabsList className="h-8">
            <TabsTrigger value="all" className="text-[12px]">All</TabsTrigger>
            <TabsTrigger value="study" className="text-[12px]">Study</TabsTrigger>
            <TabsTrigger value="tasks" className="text-[12px]">Tasks</TabsTrigger>
            <TabsTrigger value="calendar" className="text-[12px]">Calendar</TabsTrigger>
            <TabsTrigger value="resources" className="text-[12px]">Resources</TabsTrigger>
            <TabsTrigger value="members" className="text-[12px]">Members</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* Feed Content */}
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
                <div key={act.id} className="flex items-start gap-3 p-3.5 hover:bg-muted/20 transition-colors">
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

                        <Badge variant="secondary" className={cn("gap-1 text-[9.5px] px-1.5 py-0 font-normal", badge.className)}>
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

          {/* Load More Button */}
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
