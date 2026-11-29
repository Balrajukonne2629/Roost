import { useMemo, useState, useEffect } from "react";
import {
  Flame,
  ArrowUpRight,
  Users,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useLiveSessions } from "@/lib/live-sessions";
import { useAuth } from "@/lib/auth";
import { Link } from "@tanstack/react-router";
import { getMemberCurrentTodayHours, formatHumanHours } from "@/lib/analytics-engine";
import { useStudyAnalytics } from "@/lib/study-analytics";
import { cn } from "@/lib/utils";
import { DashboardFab } from "./dashboard-fab";
import { DashboardCard } from "../dashboard/common/dashboard-card";
import {
  PersonalActivityHero,
  CombinedActivitySessionsCard,
} from "../dashboard/blocks/personal-activity-block";
import { TasksBlock } from "../dashboard/blocks/tasks-block";
import { CalendarBlock } from "../dashboard/blocks/calendar-block";

function useTick(intervalMs = 1000) {
  const [, setT] = useState(0);
  useEffect(() => {
    const i = setInterval(() => setT((n) => n + 1), intervalMs);
    return () => clearInterval(i);
  }, [intervalMs]);
}

function fmtDuration(seconds: number): string {
  if (seconds <= 0) return "0m";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function formatLastActive(updatedAt?: string | null): string {
  if (!updatedAt) return "2h ago";
  const ms = Date.now() - new Date(updatedAt).getTime();
  if (isNaN(ms) || ms <= 0) return "recently";
  const mins = Math.floor(ms / 60000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function Dashboard() {
  useTick(1000);
  const [isEntered, setIsEntered] = useState(false);
  const { members, me, stopTimer } = useLiveSessions();

  useEffect(() => {
    const raf = requestAnimationFrame(() => setIsEntered(true));
    return () => cancelAnimationFrame(raf);
  }, []);
  const { profile } = useAuth();
  const analytics = useStudyAnalytics();
  const now = Date.now();

  const getMemberTodayHours = (m: any) => {
    return getMemberCurrentTodayHours(m, now, profile?.id || "");
  };

  const online = members.filter((m) => m.online);

  const isMySessionActive =
    me &&
    (me.status === "studying" ||
      me.status === "coding" ||
      me.status === "reading" ||
      me.status === "break" ||
      me.status === "paused");
  const mySessionMs = me?.session_start ? Math.max(0, now - new Date(me.session_start).getTime()) : 0;
  const inFlightSeconds = isMySessionActive ? Math.floor(mySessionMs / 1000) : 0;

  const todayTotalSeconds = analytics.today.totalFocusSeconds + inFlightSeconds;

  // Calculate real 7-day focus trend data for Weekly Progress
  const weeklyChartData = useMemo(() => {
    return analytics.dailyTrend.map((pt) => {
      let sec = pt.seconds;
      let count = pt.sessionCount;
      if (pt.isToday && inFlightSeconds > 0) {
        sec += inFlightSeconds;
        count += 1;
      }
      return {
        day: pt.day,
        date: pt.date,
        seconds: sec,
        hours: Math.round((sec / 3600) * 10) / 10,
        sessionCount: count,
        isToday: pt.isToday,
        target: 4.0,
      };
    });
  }, [analytics.dailyTrend, inFlightSeconds]);

  const weeklyTotalSeconds = useMemo(() => {
    return weeklyChartData.reduce((sum, d) => sum + d.seconds, 0);
  }, [weeklyChartData]);
  const weeklyProgressPercent = Math.min(100, Math.round((weeklyTotalSeconds / (28 * 3600)) * 100));

  return (
    <div className="p-4 lg:p-6 xl:p-8 max-w-[1536px] mx-auto space-y-4 pb-20 text-foreground">
      {/* 1. GREETING HEADER */}
      <header className="dashboard-block-rise-1 flex flex-col sm:flex-row sm:items-center justify-between gap-1 pb-0.5">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
            Workspace · Hive
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground mt-0.5">
            Good {new Date().getHours() < 12 ? "morning" : new Date().getHours() < 18 ? "afternoon" : "evening"},{" "}
            {profile?.full_name?.split(" ")[0] || "Balraju"}. 👋
          </h1>
        </div>
        <div className="text-xs sm:text-sm font-medium text-muted-foreground">
          {new Date().toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}
        </div>
      </header>

      {/* 2. HERO ROW (2 COLUMNS: ~68% Focus Command / ~32% Team Presence) */}
      <div className="dashboard-block-rise-2 grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
        {/* Left Column: Personal Focus Command with folded inline stats */}
        <div className="md:col-span-8 flex flex-col">
          <PersonalActivityHero className="flex-1" />
        </div>

        {/* Right Column: Compact Team Presence List */}
        <div className="md:col-span-4 flex flex-col">
          <DashboardCard
            title="Team Presence"
            icon={<Users className="w-4 h-4 text-sky-500" />}
            badge={
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border border-emerald-500/20 bg-emerald-500/10 text-emerald-500 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                {online.length} Online
              </span>
            }
            action={
              <Link to="/team" className="text-xs text-primary font-medium hover:underline flex items-center gap-0.5">
                <span>View all</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            }
            className="flex-1 flex flex-col justify-between"
          >
            <div className="space-y-2 flex-1 flex flex-col justify-around py-0.5">
              {members.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  No teammates connected
                </div>
              ) : (
                members.slice(0, 4).map((m) => {
                  const isMe = m.user_id === profile?.id || m.user_id === me?.user_id;
                  const memberTodayHrs = getMemberTodayHours(m);
                  return (
                    <div
                      key={m.user_id}
                      className={cn(
                        "flex items-center justify-between p-2 rounded-xl transition-colors text-xs border bg-card/60",
                        m.online ? "border-emerald-500/20 hover:bg-muted/40" : "border-border/60 opacity-80 hover:opacity-100"
                      )}
                    >
                      {/* Identity */}
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative shrink-0">
                          <Avatar className="w-7 h-7 border border-border">
                            {m.avatar_url && <AvatarImage src={m.avatar_url} alt={m.name} />}
                            <AvatarFallback
                              className="text-[10px] font-semibold"
                              style={{ backgroundColor: m.color + "22", color: m.color }}
                            >
                              {m.initials}
                            </AvatarFallback>
                          </Avatar>
                          {m.online && (
                            <span className="absolute bottom-0 right-0 w-2 h-2 rounded-full bg-emerald-500 border border-card" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1 min-w-0">
                            <span className="font-semibold truncate text-foreground text-[12.5px]">{m.name}</span>
                            {isMe && (
                              <span className="px-1 py-0.1 rounded text-[9px] bg-primary/15 text-primary font-medium shrink-0">
                                You
                              </span>
                            )}
                          </div>
                          <div className="text-[10.5px] text-foreground/75 font-medium truncate">
                            {m.online
                              ? (m.status === "studying" || m.status === "coding" || m.status === "reading"
                                ? `● ${m.status.charAt(0).toUpperCase() + m.status.slice(1)}${m.subject && m.subject !== "—" ? ` · ${m.subject}` : ""}`
                                : "● Online")
                              : `Last active ${formatLastActive(m.updated_at)}`}
                          </div>
                        </div>
                      </div>

                      {/* Metric */}
                      <div className="text-right shrink-0 ml-2 font-mono text-[11px] tabular-nums">
                        <div className="font-bold text-foreground">{formatHumanHours(memberTodayHrs)}</div>
                        <div className="text-[10px] text-foreground/70 font-medium">{m.streak || 0}d streak</div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </DashboardCard>
        </div>
      </div>

      {/* 3. COMBINED ACTIVITY DISTRIBUTION & RECENT SESSIONS CARD */}
      <div className="dashboard-block-rise-3">
        <CombinedActivitySessionsCard />
      </div>

      {/* 4. SLIM WEEKLY PROGRESS STRIP WITH INLINE 7-DAY SPARKLINE */}
      <div className="dashboard-block-rise-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 sm:p-4 rounded-xl bg-card border border-border text-xs shadow-xs">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary grid place-items-center shrink-0">
            <Flame className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[10px] uppercase font-bold tracking-wider text-foreground/70">
              Weekly Progress
            </div>
            <div className="font-medium text-foreground/90 mt-0.5 truncate text-xs sm:text-[12.5px]">
              This week: <span className="font-mono font-bold text-foreground tabular-nums">{fmtDuration(weeklyTotalSeconds || todayTotalSeconds)}</span> of <span className="font-mono font-bold text-foreground tabular-nums">28h</span> goal —{" "}
              <span className={weeklyProgressPercent >= 20 ? "text-emerald-500 font-semibold" : "text-amber-500 font-semibold"}>
                {weeklyProgressPercent >= 20 ? "on pace" : "pacing"} ({weeklyProgressPercent}%)
              </span>
            </div>
          </div>

          {/* 7-Day Sparkline Bar Footprint (~60-80px) */}
          <div className="hidden sm:flex items-end gap-1 h-5 px-2 py-0.5 rounded-md bg-muted/40 border border-border/50 shrink-0" title="7-day focus distribution">
            {weeklyChartData.map((d, idx) => {
              const maxVal = Math.max(...weeklyChartData.map((w) => w.hours), 1);
              const heightPct = d.hours > 0 ? Math.max(25, Math.min(100, (d.hours / maxVal) * 100)) : 15;
              return (
                <div
                  key={idx}
                  className={cn(
                    "w-1.5 rounded-xs transition-all",
                    d.isToday
                      ? "bg-primary ring-1 ring-primary/60"
                      : d.hours > 0
                      ? "bg-primary/80"
                      : "bg-muted-foreground/30"
                  )}
                  style={{ height: `${heightPct}%` }}
                />
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-4 sm:max-w-xs justify-end shrink-0">
          <div className="w-24 sm:w-32 h-2 rounded-full bg-secondary overflow-hidden">
            <div
              className="h-full bg-primary rounded-full transition-[width] duration-700 ease-out"
              style={{ width: isEntered ? `${weeklyProgressPercent}%` : "0%" }}
            />
          </div>
          <Link
            to="/analytics"
            className="text-primary hover:underline font-semibold flex items-center gap-1 shrink-0 text-xs"
          >
            <span>Analytics</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* 5. TASKS & CALENDAR MODULAR BLOCKS (2-COLUMN GRID) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <TasksBlock />
        <CalendarBlock />
      </div>

      {/* Floating Action Button */}
      <DashboardFab />
    </div>
  );
}

export function ComingSoon({ title, description }: { title: string; description: string }) {
  return (
    <div className="p-6 max-w-[1400px]">
      <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Hive</div>
      <h1 className="text-lg font-semibold tracking-tight mt-0.5">{title}</h1>
      <p className="text-[13px] text-muted-foreground mt-1 max-w-lg">{description}</p>
      <div className="mt-5 hive-card p-6 text-[13px] text-muted-foreground">
        This module is scaffolded. Real-time data will light up once the workspace database is connected.
      </div>
    </div>
  );
}

/* ============================================================================
   DEPRECATED MONOLITHIC WIDGETS (RETAINED FOR PARITY REFERENCE)
   ============================================================================
   Below are legacy subcomponents from the initial monolithic dashboard.tsx
   which have now been replaced by the modular components in src/components/dashboard/blocks/*:
   - TasksBlock (src/components/dashboard/blocks/tasks-block.tsx)
   - CalendarBlock (src/components/dashboard/blocks/calendar-block.tsx)
   - PersonalActivityBlock (src/components/dashboard/blocks/personal-activity-block.tsx)
     (contains live focus controls and <button onClick={() => stopTimer()}>Stop & Save</button>)

function DeprecatedScheduleRow({
  title,
  icon: Icon,
  iconBg,
  events,
  emptyText,
  isOpen,
  onToggle,
}: {
  title: string;
  icon: any;
  iconBg: string;
  events: any[];
  emptyText: string;
  isOpen: boolean;
  onToggle: () => void;
}) {
  return null;
}
============================================================================ */

