import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useTeamPresence, teamPresenceService } from "@/lib/services/team-presence.service";
import type { MemberPresence, PresenceStatus } from "@/lib/repositories/presence.repository";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Users, Search, WifiOff, Clock, Activity, BookOpen, Radio,
  Timer, Sparkles, CheckCircle2, UserCheck
} from "lucide-react";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/team")({
  head: () => ({
    meta: [
      { title: "Team Presence · Roost" },
      { name: "description", content: "Realtime presence tracking of team members, study sessions, and live activity." },
    ],
  }),
  component: TeamPresencePage,
});

function formatLastSeen(iso: string): string {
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

const DEFAULT_DEMO_MEMBERS: MemberPresence[] = [
  {
    user_id: "usr-1",
    user_name: "Konne Balraju",
    status: "studying",
    last_seen: new Date().toISOString(),
    current_activity: "Deep Work Session",
    current_subject: "Advanced Data Structures & Algorithms",
    study_session_started_at: new Date(Date.now() - 25 * 60000).toISOString(),
  },
  {
    user_id: "usr-2",
    user_name: "Sarah Chen",
    status: "online",
    last_seen: new Date(Date.now() - 2 * 60000).toISOString(),
    current_activity: "Reviewing Knowledge Vault Notes",
    current_subject: "React & TypeScript",
  },
  {
    user_id: "usr-3",
    user_name: "Alex Rivera",
    status: "studying",
    last_seen: new Date(Date.now() - 5 * 60000).toISOString(),
    current_activity: "Focus Study Timer",
    current_subject: "Machine Learning Concepts",
    study_session_started_at: new Date(Date.now() - 40 * 60000).toISOString(),
  },
  {
    user_id: "usr-4",
    user_name: "Priya Sharma",
    status: "offline",
    last_seen: new Date(Date.now() - 3 * 3600000).toISOString(),
    current_activity: "Offline",
  },
];

function TeamPresencePage() {
  const { members: liveMembers, isOnline } = useTeamPresence(DEFAULT_DEMO_MEMBERS[0]);
  const [q, setQ] = useState("");
  const [filterTab, setFilterTab] = useState<"all" | "online" | "studying" | "offline">("all");

  // Fallback to demo members if initial live presence list is empty
  const displayMembers = useMemo(() => {
    return liveMembers.length > 0 ? liveMembers : DEFAULT_DEMO_MEMBERS;
  }, [liveMembers]);

  // Sort & Filter Members
  const filteredAndSortedMembers = useMemo(() => {
    return displayMembers
      .filter((m) => {
        if (filterTab === "online" && m.status !== "online") return false;
        if (filterTab === "studying" && m.status !== "studying") return false;
        if (filterTab === "offline" && m.status !== "offline") return false;

        if (q && !m.user_name.toLowerCase().includes(q.toLowerCase())) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Priority 1: Studying / Online first
        const statusWeight: Record<PresenceStatus, number> = {
          studying: 3,
          online: 2,
          offline: 1,
        };
        const weightDiff = (statusWeight[b.status] || 0) - (statusWeight[a.status] || 0);
        if (weightDiff !== 0) return weightDiff;

        // Priority 2: Recently active
        return new Date(b.last_seen).getTime() - new Date(a.last_seen).getTime();
      });
  }, [displayMembers, filterTab, q]);

  // Metrics
  const totalCount = displayMembers.length;
  const onlineCount = displayMembers.filter((m) => m.status === "online").length;
  const studyingCount = displayMembers.filter((m) => m.status === "studying").length;
  const offlineCount = displayMembers.filter((m) => m.status === "offline").length;

  return (
    <div className="p-4 lg:p-6 max-w-[1400px] mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Team & Workspace</div>
          <h1 className="text-lg font-semibold tracking-tight mt-0.5">Team Presence</h1>
        </div>

        {!isOnline ? (
          <Badge variant="secondary" className="gap-1.5 text-[11px] bg-amber-500/10 text-amber-600 border-amber-500/20 font-medium self-start sm:self-auto">
            <WifiOff className="w-3.5 h-3.5" /> Offline - showing last known presence
          </Badge>
        ) : (
          <Badge variant="secondary" className="gap-1.5 text-[11px] bg-emerald-500/10 text-emerald-600 border-emerald-500/20 font-medium self-start sm:self-auto">
            <Radio className="w-3.5 h-3.5 animate-pulse text-emerald-500" /> Realtime Presence Connected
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
            placeholder="Search workspace members by name..."
            className="pl-8 h-8 text-[12.5px]"
          />
        </div>

        <Tabs value={filterTab} onValueChange={(v) => setFilterTab(v as any)}>
          <TabsList className="h-8">
            <TabsTrigger value="all" className="text-[12px]">All ({totalCount})</TabsTrigger>
            <TabsTrigger value="online" className="text-[12px]">Online ({onlineCount})</TabsTrigger>
            <TabsTrigger value="studying" className="text-[12px]">Studying ({studyingCount})</TabsTrigger>
            <TabsTrigger value="offline" className="text-[12px]">Offline ({offlineCount})</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* Member Cards Grid */}
      {filteredAndSortedMembers.length === 0 ? (
        <div className="hive-card p-10 text-center text-[13px] text-muted-foreground">
          <Users className="w-6 h-6 mx-auto mb-2 opacity-40" />
          No team members match your search or selected filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredAndSortedMembers.map((member) => {
            const initials = member.user_name ? member.user_name.slice(0, 2).toUpperCase() : "M";

            return (
              <div key={member.user_id} className="hive-card p-4 space-y-3 relative overflow-hidden">
                <div className="flex items-start gap-3">
                  {/* Avatar & Status Dot */}
                  <div className="relative shrink-0">
                    <Avatar className="w-10 h-10 border border-border">
                      {member.user_avatar && <AvatarImage src={member.user_avatar} alt={member.user_name} />}
                      <AvatarFallback className="text-[11px] font-semibold bg-muted text-muted-foreground">
                        {initials}
                      </AvatarFallback>
                    </Avatar>

                    <span
                      className={cn(
                        "absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-background",
                        member.status === "online" && "bg-emerald-500",
                        member.status === "studying" && "bg-blue-500 animate-pulse",
                        member.status === "offline" && "bg-slate-400 dark:bg-slate-600"
                      )}
                    />
                  </div>

                  {/* Member Name & Status */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <h3 className="text-[13.5px] font-semibold text-foreground truncate">
                        {member.user_name}
                      </h3>

                      {member.status === "studying" ? (
                        <Badge variant="secondary" className="gap-1 text-[9.5px] px-1.5 py-0 bg-blue-500/10 text-blue-600 border-blue-500/20 font-medium">
                          <Timer className="w-2.5 h-2.5 animate-spin" /> Studying
                        </Badge>
                      ) : member.status === "online" ? (
                        <Badge variant="secondary" className="gap-1 text-[9.5px] px-1.5 py-0 bg-emerald-500/10 text-emerald-600 border-emerald-500/20 font-medium">
                          <UserCheck className="w-2.5 h-2.5" /> Online
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-[9.5px] px-1.5 py-0 text-muted-foreground font-normal">
                          Offline
                        </Badge>
                      )}
                    </div>

                    <div className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>Last active: {formatLastSeen(member.last_seen)}</span>
                    </div>
                  </div>
                </div>

                {/* Activity & Focus Subject details */}
                <div className="space-y-1.5 pt-2 border-t border-border/50 text-[12px]">
                  {member.current_subject && (
                    <div className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400 font-medium">
                      <BookOpen className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{member.current_subject}</span>
                    </div>
                  )}

                  <div className="text-muted-foreground text-[11.5px] flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{member.current_activity || "No active task"}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
