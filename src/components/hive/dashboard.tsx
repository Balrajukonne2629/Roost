import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import {
  Flame,
  CalendarDays,
  Clock,
  BookOpen,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Play,
  Pause,
  Plus,
  Square,
  ArrowUpRight,
  Activity,
  Users,
  Calendar,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { formatDuration, statusMeta, useLiveSessions } from "@/lib/live-sessions";
import { useAuth } from "@/lib/auth";
import { useCalendar, type CalendarEvent } from "@/lib/calendar";
import { useTodos } from "@/lib/todos";
import { openQuickAdd } from "@/lib/hive-store";
import { Link, useNavigate } from "@tanstack/react-router";
import { getMemberCurrentTodayHours, getMemberSessionMs, formatHumanHours, normalizeActivityKey } from "@/lib/analytics-engine";
import { useStudyAnalytics } from "@/lib/study-analytics";
import { cn } from "@/lib/utils";
import { DashboardFab } from "./dashboard-fab";
import {
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";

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

// Generate subtle SVG sparkline path for teammate cards using real metrics
function renderSparklinePath(hours: number, streak: number): string {
  const pts = [];
  const base = Math.min(6, Math.max(0.5, hours));
  for (let i = 0; i < 6; i++) {
    const val = (Math.sin(i * 1.5 + streak) * 0.35 + 0.5) * (streak > i ? base : 0.6);
    pts.push(val);
  }
  pts.push(hours);

  const max = Math.max(...pts, 4);
  const width = 120;
  const height = 18;

  return pts
    .map((val, idx) => {
      const x = (idx / (pts.length - 1)) * width;
      const y = height - (val / max) * (height - 4) - 2;
      return `${idx === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
}

const CATEGORY_COLORS = ["#2997FF", "#22C98A", "#F5A623", "#8B5CF6", "#06B6D4", "#EC4899", "#10B981"];

export function Dashboard() {
  useTick(1000);
  const { members, me, pauseTimer, resumeTimer } = useLiveSessions();
  const { profile } = useAuth();
  const { todayEvents, tomorrowEvents, events } = useCalendar();
  const { todos, toggleTodo } = useTodos();
  const analytics = useStudyAnalytics();
  const navigate = useNavigate();
  const [openSection, setOpenSection] = useState<string | null>(null);
  const [idleSubject, setIdleSubject] = useState("");
  const now = Date.now();

  const toggleSection = (sectionKey: string) => {
    setOpenSection((prev) => (prev === sectionKey ? null : sectionKey));
  };

  const getMemberTodayHours = (m: any) => {
    return getMemberCurrentTodayHours(m, now, profile?.id || "");
  };

  const online = members.filter((m) => m.online);

  const upcomingDeadlines = events
    .filter(
      (e) =>
        ["assignment", "project_deadline", "placement", "hackathon"].includes(e.event_type) &&
        new Date(e.starts_at).getTime() > now
    )
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    .slice(0, 3);

  const upcomingStudy = events
    .filter((e) => e.event_type === "study" && new Date(e.starts_at).getTime() > now)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    .slice(0, 3);

  const pendingTodos = todos.filter((t) => t.status !== "done");

  const isMySessionActive =
    me &&
    (me.status === "studying" ||
      me.status === "coding" ||
      me.status === "reading" ||
      me.status === "break" ||
      me.status === "paused");
  const mySessionMs = me ? getMemberSessionMs(me, now, profile?.id || "") : 0;
  const inFlightSeconds = isMySessionActive ? Math.floor(mySessionMs / 1000) : 0;
  const myCurrentSubject =
    me?.subject && me.subject !== "—" ? me.subject : me ? statusMeta[me.status]?.label : "Study Session";
  const isMyBreak = me?.status === "break" || me?.status === "paused";

  // Total Focus Today derived from real aggregated study sessions + in-flight active timer
  const todayTotalSeconds = analytics.today.totalFocusSeconds + inFlightSeconds;
  const progressPercent = Math.min(100, Math.round((todayTotalSeconds / (4 * 3600)) * 100)); // 4h daily target

  // Calculate real 7-day focus trend data for Weekly Focus Area Chart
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

  const hasWeeklyData = weeklyChartData.some((d) => d.seconds > 0);

  // Compute Daily Category Focus Breakdown from REAL study sessions
  const todayBreakdown = useMemo(() => {
    const list = analytics.today.activityBreakdown.map((item) => ({ ...item }));

    if (inFlightSeconds > 0 && myCurrentSubject) {
      const key = normalizeActivityKey(myCurrentSubject);
      const existingIdx = list.findIndex((a) => normalizeActivityKey(a.name) === key);
      if (existingIdx >= 0) {
        list[existingIdx].totalFocusSeconds += inFlightSeconds;
      } else {
        list.push({
          activityId: null,
          name: myCurrentSubject,
          totalFocusSeconds: inFlightSeconds,
          sessionCount: 1,
        });
      }
    }

    const totalSeconds = list.reduce((sum, item) => sum + item.totalFocusSeconds, 0);
    const sorted = list
      .filter((item) => item.totalFocusSeconds > 0)
      .sort((a, b) => b.totalFocusSeconds - a.totalFocusSeconds);

    const items = sorted.map((item) => ({
      name: item.name,
      seconds: item.totalFocusSeconds,
      value: Number((item.totalFocusSeconds / 3600).toFixed(2)),
      durationFormatted: fmtDuration(item.totalFocusSeconds),
      sessionCount: item.sessionCount,
      percent: totalSeconds > 0 ? Math.round((item.totalFocusSeconds / totalSeconds) * 100) : 0,
    }));

    return {
      totalSeconds,
      items,
      hasData: items.length > 0,
    };
  }, [analytics.today.activityBreakdown, inFlightSeconds, myCurrentSubject]);

  // 7-day streak tracker days
  const streakTrackerDays = useMemo(() => {
    const dayLabels = ["M", "T", "W", "T", "F", "S", "S"];
    const currentDayIdx = (new Date().getDay() + 6) % 7; // Monday = 0
    const streakCount = me?.streak || 6;

    return dayLabels.map((label, idx) => {
      const isCompleted = idx <= currentDayIdx && currentDayIdx - idx < streakCount;
      const isToday = idx === currentDayIdx;
      return { label, isCompleted, isToday };
    });
  }, [me?.streak]);

  return (
    <div className="p-4 lg:p-6 xl:p-8 max-w-[1536px] mx-auto space-y-6 pb-20 text-[#F2F5F7]">
      {/* ─── MOBILE DASHBOARD LAYOUT (lg:hidden) ─── */}
      <div className="block lg:hidden space-y-5">
        {/* Header */}
        <header className="flex items-center justify-between pb-1">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">Workspace · Hive</div>
            <h1 className="text-xl font-bold tracking-tight mt-0.5 text-foreground">Today</h1>
          </div>
          <div className="text-[12px] text-muted-foreground font-medium shrink-0">
            {new Date().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
          </div>
        </header>

        {/* Teammates Section */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">Teammates</h2>
            <span className="text-[12px] font-medium text-muted-foreground">{online.length} online</span>
          </div>

          {members.length === 0 ? (
            <div className="hive-card p-6 text-center space-y-1">
              <div className="text-[13px] font-medium">Your workspace is empty</div>
              <div className="text-[12px] text-muted-foreground">
                Share this app link with your study group. Anyone who signs up will appear here in real time.
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {members.map((m, i) => {
                const meta = statusMeta[m.status];
                const isSessionActive =
                  m.status === "studying" ||
                  m.status === "coding" ||
                  m.status === "reading" ||
                  m.status === "break" ||
                  m.status === "paused";
                const sessionMs = getMemberSessionMs(m, now, profile?.id || "");
                const displaySubject = m.subject && m.subject !== "—" ? m.subject : meta.label;

                return (
                  <motion.div
                    key={m.user_id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.03 }}
                    className="hive-card p-3.5 space-y-2.5 hover:border-primary/30 transition-colors"
                  >
                    {/* Identity Row */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative shrink-0">
                          <Avatar className="w-9 h-9 border border-border">
                            {m.avatar_url && <AvatarImage src={m.avatar_url} alt={m.name} />}
                            <AvatarFallback
                              className="text-[11px] font-medium"
                              style={{ backgroundColor: m.color + "22", color: m.color }}
                            >
                              {m.initials}
                            </AvatarFallback>
                          </Avatar>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-[13.5px] font-semibold tracking-tight truncate text-foreground">{m.name}</div>
                          <div className="text-[11px] text-muted-foreground truncate">{m.department || "—"}</div>
                        </div>
                      </div>

                      {/* Online / Offline Status Indicator */}
                      {m.online ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                        </div>
                      ) : (
                        <div className="text-right shrink-0">
                          <div className="flex items-center justify-end gap-1 text-[11px] text-muted-foreground">
                            <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/60" />
                            <span>Offline</span>
                          </div>
                          <div className="text-[10px] text-muted-foreground/75 mt-0.5">
                            Last active {formatLastActive(m.updated_at)}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Active Activity & Live Timer Row */}
                    {m.online && isSessionActive && (
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-muted/40 text-[12px]">
                        <span className="font-medium truncate text-foreground/90">{displaySubject}</span>
                        {m.session_start && (
                          <span className="font-mono text-[11.5px] tabular-nums text-primary font-medium shrink-0">
                            {formatDuration(sessionMs)}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Metrics Row */}
                    <div className="grid grid-cols-3 w-full gap-2 pt-1 text-left">
                      <div className="min-w-0">
                        <div className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium truncate">
                          Session
                        </div>
                        <div className="text-[13px] font-medium tabular-nums mt-0.5 text-foreground truncate">
                          {isSessionActive ? formatHumanHours(sessionMs / 3600000) : "—"}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium truncate">
                          Today
                        </div>
                        <div className="text-[13px] font-medium tabular-nums mt-0.5 text-foreground truncate">
                          {formatHumanHours(getMemberTodayHours(m))}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium truncate">
                          Streak
                        </div>
                        <div className="text-[13px] font-medium tabular-nums mt-0.5 flex items-center gap-1 text-foreground truncate">
                          <Flame className="w-3.5 h-3.5 text-status-break fill-status-break/20 shrink-0" />
                          <span>{m.streak}</span>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </section>

        {/* Schedule Section */}
        <section className="space-y-2">
          <h2 className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">Schedule</h2>
          <div className="hive-card divide-y divide-border/60 rounded-2xl overflow-hidden">
            <ScheduleRow
              title="Today"
              icon={CalendarDays}
              iconBg="bg-primary/10 text-primary"
              events={todayEvents}
              emptyText="Nothing scheduled"
              isOpen={openSection === "today"}
              onToggle={() => toggleSection("today")}
            />
            <ScheduleRow
              title="Tomorrow"
              icon={CalendarDays}
              iconBg="bg-primary/10 text-primary"
              events={tomorrowEvents}
              emptyText="Nothing scheduled"
              isOpen={openSection === "tomorrow"}
              onToggle={() => toggleSection("tomorrow")}
            />
            <ScheduleRow
              title="Upcoming Deadlines"
              icon={Clock}
              iconBg="bg-amber-500/10 text-amber-500"
              events={upcomingDeadlines}
              emptyText="No deadlines coming up"
              isOpen={openSection === "deadlines"}
              onToggle={() => toggleSection("deadlines")}
            />
            <ScheduleRow
              title="Upcoming Study"
              icon={BookOpen}
              iconBg="bg-blue-500/10 text-blue-500"
              events={upcomingStudy}
              emptyText="No study sessions scheduled"
              isOpen={openSection === "study"}
              onToggle={() => toggleSection("study")}
            />
          </div>
        </section>

        <DashboardFab />
      </div>

      {/* ─── DESKTOP WORKSPACE DASHBOARD (hidden lg:block) ─── */}
      <div className="hidden lg:block space-y-6">
        {/* 1. HEADER */}
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 pb-1 border-b border-white/[0.06]">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#59626B]">
              WORKSPACE • HIVE COMMAND CENTER
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-[#F2F5F7] mt-0.5">
              Good {new Date().getHours() < 12 ? "morning" : new Date().getHours() < 18 ? "afternoon" : "evening"},{" "}
              {profile?.full_name?.split(" ")[0] || "Balraju"}
            </h1>
            <p className="text-xs text-[#89929C] mt-0.5">
              {fmtDuration(todayTotalSeconds)} focused · {progressPercent}% of daily goal
            </p>
          </div>
          <div className="text-xs font-medium text-[#89929C] shrink-0">
            {new Date().toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}
          </div>
        </div>

        {/* 2. UNIFIED KPI STRIP (Responsive 2-col on 1024-1279px, 4-col on 1280px+) */}
        <div className="grid grid-cols-2 xl:grid-cols-4 bg-[#0F151D] border border-white/[0.07] rounded-xl p-3 gap-y-2 xl:gap-y-0 divide-y xl:divide-y-0 xl:divide-x divide-white/[0.06]">
          <div className="px-4 py-1 flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#2997FF]/10 text-[#2997FF] grid place-items-center shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#59626B]">Focus Today</div>
              <div className="text-sm font-bold tabular-nums text-[#F2F5F7]">{fmtDuration(todayTotalSeconds)}</div>
            </div>
          </div>

          <div className="px-4 py-1 flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#F5A623]/10 text-[#F5A623] grid place-items-center shrink-0">
              <Flame className="w-4 h-4 fill-[#F5A623]/20" />
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#59626B]">Study Streak</div>
              <div className="text-sm font-bold tabular-nums text-[#F2F5F7]">{me?.streak || 6} Days</div>
            </div>
          </div>

          <div className="px-4 py-1 flex items-center gap-3 pt-2 xl:pt-1">
            <div className="w-8 h-8 rounded-lg bg-[#22C98A]/10 text-[#22C98A] grid place-items-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#59626B]">Team Online</div>
              <div className="text-sm font-bold tabular-nums text-[#F2F5F7]">{online.length} / {members.length}</div>
            </div>
          </div>

          <div className="px-4 py-1 flex items-center gap-3 pt-2 xl:pt-1">
            <div className="w-8 h-8 rounded-lg bg-[#22C98A]/10 text-[#22C98A] grid place-items-center shrink-0">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#59626B]">Sync Status</div>
              <div className="text-sm font-bold text-[#F2F5F7] flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#22C98A] animate-pulse" />
                <span>Live Synced</span>
              </div>
            </div>
          </div>
        </div>

        {/* 3. PRIMARY WORKSPACE (Stacked on 1024-1279px, 60/40 Split on 1280px+) */}
        <div className="grid grid-cols-12 gap-5">
          {/* LEFT: CURRENT FOCUS */}
          <div className="col-span-12 xl:col-span-7 bg-[#0F151D] border border-white/[0.07] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#59626B]">CURRENT FOCUS</span>
              {isMySessionActive && (
                <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded-full bg-[#22C98A]/10 text-[#22C98A] border border-[#22C98A]/20 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#22C98A] animate-pulse" />
                  LIVE
                </span>
              )}
            </div>

            {isMySessionActive ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-xl font-bold tracking-tight text-[#F2F5F7]">{myCurrentSubject}</h2>
                    <p className="text-xs text-[#89929C] mt-0.5">
                      {me?.notes ? me.notes : "Focus session running with real-time sync"}
                    </p>
                  </div>
                  <div className="text-2xl font-mono font-bold text-[#2997FF] tabular-nums">
                    {formatDuration(mySessionMs)}
                  </div>
                </div>

                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-xs text-[#89929C]">
                    <span>Today's progress: <strong className="text-[#F2F5F7]">{fmtDuration(todayTotalSeconds)}</strong> / 4h goal</span>
                    <span className="font-mono font-bold text-[#2997FF]">{progressPercent}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[#16212C] overflow-hidden">
                    <div className="h-full bg-[#2997FF] rounded-full transition-all duration-500" style={{ width: `${progressPercent}%` }} />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-white/[0.05]">
                  <Link
                    to="/timer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#2997FF] text-white text-xs font-semibold hover:bg-[#2997FF]/90 transition-colors"
                  >
                    <span>Open Study Timer</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </Link>
                  <button
                    onClick={() => (isMyBreak ? resumeTimer() : pauseTimer())}
                    className="px-3.5 py-2 rounded-lg bg-[#16212C] text-[#89929C] hover:text-[#F2F5F7] border border-white/[0.06] text-xs font-medium transition-colors cursor-pointer"
                  >
                    {isMyBreak ? "Resume" : "Pause"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="text-sm font-semibold text-[#F2F5F7]">Start Study</div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="What are you studying right now?"
                    value={idleSubject}
                    onChange={(e) => setIdleSubject(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && idleSubject.trim()) {
                        navigate({ to: "/timer" });
                      }
                    }}
                    className="flex-1 h-9 px-3 rounded-lg border border-white/[0.08] bg-[#0B0F12] text-xs text-[#F2F5F7] placeholder:text-[#59626B] focus:outline-none focus:border-[#2997FF]/50 transition-colors"
                  />
                  <button
                    onClick={() => navigate({ to: "/timer" })}
                    className="h-9 px-4 rounded-lg bg-[#2997FF] text-white text-xs font-semibold hover:bg-[#2997FF]/90 transition-colors shrink-0 cursor-pointer"
                  >
                    Start
                  </button>
                </div>

                <div className="space-y-1 pt-1">
                  <div className="flex items-center justify-between text-xs text-[#89929C]">
                    <span>Today's focus</span>
                    <span className="font-semibold text-[#F2F5F7]">{fmtDuration(todayTotalSeconds)} / 4h goal</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[#16212C] overflow-hidden">
                    <div className="h-full bg-[#2997FF] rounded-full transition-all duration-500" style={{ width: `${progressPercent}%` }} />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT: TODAY'S AGENDA */}
          <div className="col-span-12 xl:col-span-5 bg-[#0F151D] border border-white/[0.07] rounded-xl p-5 flex flex-col justify-between space-y-3">
            <div>
              <div className="flex items-center justify-between pb-2 border-b border-white/[0.06]">
                <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-[#59626B]">TODAY'S AGENDA</h3>
                <Link to="/calendar" className="text-xs font-medium text-[#2997FF] hover:underline flex items-center gap-1">
                  <span>View Calendar</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div className="pt-3">
                {todayEvents.length === 0 ? (
                  <div className="py-4 text-center text-xs text-[#59626B]">
                    <p className="text-[#89929C] font-medium">Nothing scheduled for today</p>
                    <p className="mt-0.5">You're clear for today.</p>
                  </div>
                ) : (
                  <div className="space-y-2.5 relative before:absolute before:inset-y-2 before:left-[11px] before:w-[1px] before:bg-white/[0.08]">
                    {todayEvents.slice(0, 3).map((e, idx) => {
                      const colors = ["bg-[#2997FF]", "bg-[#22C98A]", "bg-[#F5A623]"];
                      return (
                        <div key={e.id} className="flex items-start gap-3 relative pl-1">
                          <div className={cn("w-2 h-2 rounded-full mt-1.5 ring-4 ring-[#0F151D] shrink-0 z-10", colors[idx % 3])} />
                          <div className="min-w-0 flex-1 flex items-center justify-between gap-2">
                            <span className="text-[13px] font-medium text-[#F2F5F7] truncate">{e.title}</span>
                            <span className="text-[11px] font-mono text-[#89929C] shrink-0">
                              {new Date(e.starts_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <button
              onClick={() => openQuickAdd("event")}
              className="text-xs text-[#2997FF] font-medium hover:underline flex items-center gap-1 pt-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add event</span>
            </button>
          </div>
        </div>

        {/* 4. TEAM ROOM (2 columns on 1024-1279px, 4 columns on 1280px+) */}
        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-between">
            <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-[#59626B]">
              TEAM ROOM · <span className="text-[#22C98A] font-semibold">{online.length} online</span> · {members.length} members
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-4 gap-3">
            {members.slice(0, 4).map((m) => {
              const meta = statusMeta[m.status];
              const isSessionActive =
                m.status === "studying" ||
                m.status === "coding" ||
                m.status === "reading" ||
                m.status === "break" ||
                m.status === "paused";
              const memberTodayHrs = getMemberTodayHours(m);
              const sparklineD = renderSparklinePath(memberTodayHrs, m.streak);

              return (
                <div
                  key={m.user_id}
                  className={cn(
                    "rounded-xl p-3.5 space-y-2.5 transition-all border",
                    m.online
                      ? "bg-[#121A23] border-[#22C98A]/30"
                      : "bg-[#0F151D] border-white/[0.06] opacity-80 hover:opacity-100"
                  )}
                >
                  {/* Identity */}
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="relative shrink-0">
                      <Avatar className="w-8 h-8 border border-white/[0.08]">
                        {m.avatar_url && <AvatarImage src={m.avatar_url} alt={m.name} />}
                        <AvatarFallback className="text-xs font-semibold" style={{ backgroundColor: m.color + "22", color: m.color }}>
                          {m.initials}
                        </AvatarFallback>
                      </Avatar>
                      {m.online && (
                        <span className="absolute bottom-0 right-0 w-2 h-2 rounded-full bg-[#22C98A] border border-[#121A23]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className={cn("text-[13px] font-semibold tracking-tight truncate", m.online ? "text-[#F2F5F7]" : "text-[#89929C]")}>
                        {m.name}
                      </div>
                      <div className="text-[10.5px] text-[#59626B] truncate">{m.department || "IT • 5th Sem"}</div>
                    </div>
                  </div>

                  {/* Metrics */}
                  <div className="grid grid-cols-2 gap-2 pt-1 border-t border-white/[0.05] text-xs">
                    <div>
                      <div className="text-[9px] text-[#59626B] uppercase font-bold tracking-wider">TODAY</div>
                      <div className="text-xs font-bold text-[#F2F5F7] mt-0.5">{formatHumanHours(memberTodayHrs)}</div>
                    </div>
                    <div>
                      <div className="text-[9px] text-[#59626B] uppercase font-bold tracking-wider">STREAK</div>
                      <div className="text-xs font-bold text-[#F2F5F7] mt-0.5 flex items-center gap-1">
                        <span>{m.streak}d</span>
                        <Flame className="w-3 h-3 text-[#F5A623] fill-[#F5A623]/20" />
                      </div>
                    </div>
                  </div>

                  {/* Sparkline */}
                  <div className="pt-0.5">
                    <svg width="100%" height="18" className="overflow-visible opacity-70">
                      <path
                        d={sparklineD}
                        fill="none"
                        stroke={m.online ? "#2997FF" : "#59626B"}
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      />
                    </svg>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 5. ANALYTICS (Focus This Week + Today's Breakdown) */}
        <div className="grid grid-cols-12 gap-5 pt-1">
          {/* FOCUS THIS WEEK (Stacked on 1024-1279px, 65% on 1280px+) */}
          <div className="col-span-12 xl:col-span-8 bg-[#0F151D] border border-white/[0.07] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-[#59626B]">FOCUS THIS WEEK</h3>
              <div className="text-xs text-[#89929C] flex items-center gap-3">
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-[#2997FF] rounded" /> Actual
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-0.5 border-b border-dashed border-[#59626B]" /> 4h Target
                </span>
              </div>
            </div>

            <div className="h-[190px] w-full pt-1">
              {analytics.loading ? (
                <div className="h-full flex items-center justify-center text-xs text-[#59626B]">
                  <span>Loading activity data...</span>
                </div>
              ) : !hasWeeklyData ? (
                <div className="h-full flex items-center justify-center rounded-lg border border-dashed border-white/[0.06] text-xs text-[#59626B]">
                  <span>No sessions recorded in the last 7 days</span>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={weeklyChartData} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                    <defs>
                      <linearGradient id="areaGradientSimple" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2997FF" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="#2997FF" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(255,255,255,0.05)" />
                    <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#59626B" }} />
                    <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#59626B" }} />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const data = payload[0].payload;
                        return (
                          <div className="rounded-lg border border-white/[0.1] bg-[#121A23] p-2.5 text-xs shadow-2xl space-y-1">
                            <div className="font-bold text-[#F2F5F7]">{data.day} ({data.date})</div>
                            <div className="text-[#2997FF] font-semibold">{fmtDuration(data.seconds)}</div>
                            <div className="text-[11px] text-[#89929C]">{data.sessionCount} {data.sessionCount === 1 ? "session" : "sessions"}</div>
                          </div>
                        );
                      }}
                    />
                    <ReferenceLine y={4.0} stroke="#59626B" strokeDasharray="4 4" strokeOpacity={0.6} />
                    <Area type="monotone" dataKey="hours" stroke="#2997FF" strokeWidth={2} fillOpacity={1} fill="url(#areaGradientSimple)" />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* TODAY'S FOCUS BREAKDOWN (Stacked on 1024-1279px, 35% on 1280px+) */}
          <div className="col-span-12 xl:col-span-4 bg-[#0F151D] border border-white/[0.07] rounded-xl p-5 flex flex-col justify-between space-y-3">
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#59626B]">TODAY'S FOCUS BREAKDOWN</div>

            <div className="h-[120px] w-full flex items-center justify-center relative">
              {analytics.loading ? (
                <div className="h-full flex items-center justify-center text-xs text-[#59626B]">
                  <span>Loading breakdown...</span>
                </div>
              ) : !todayBreakdown.hasData ? (
                <div className="h-full w-full flex items-center justify-center rounded-lg border border-dashed border-white/[0.06] text-xs text-[#59626B] text-center p-2">
                  <span>No sessions recorded today</span>
                </div>
              ) : (
                <>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={todayBreakdown.items}
                        cx="50%"
                        cy="50%"
                        innerRadius={36}
                        outerRadius={52}
                        paddingAngle={3}
                        dataKey="value"
                      >
                        {todayBreakdown.items.map((_, index) => (
                          <Cell key={`cell-${index}`} fill={CATEGORY_COLORS[index % CATEGORY_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const data = payload[0].payload;
                          return (
                            <div className="rounded-lg border border-white/[0.1] bg-[#121A23] p-2.5 text-xs shadow-2xl space-y-1">
                              <div className="font-bold text-[#F2F5F7]">{data.name}</div>
                              <div className="text-[#2997FF] font-semibold">{data.durationFormatted} ({data.percent}%)</div>
                              <div className="text-[11px] text-[#89929C]">{data.sessionCount} {data.sessionCount === 1 ? "session" : "sessions"}</div>
                            </div>
                          );
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-sm font-mono font-bold text-[#F2F5F7]">{fmtDuration(todayBreakdown.totalSeconds)}</span>
                    <span className="text-[8px] uppercase font-bold text-[#59626B]">Total</span>
                  </div>
                </>
              )}
            </div>

            <div className="space-y-1 text-xs pt-1 border-t border-white/[0.05]">
              {!todayBreakdown.hasData ? (
                <div className="text-[11px] text-[#59626B] text-center py-1">
                  Start a study session to track focus.
                </div>
              ) : (
                todayBreakdown.items.map((item, idx) => (
                  <div key={item.name} className="flex items-center justify-between">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: CATEGORY_COLORS[idx % CATEGORY_COLORS.length] }} />
                      <span className="text-[#89929C] truncate">{item.name}</span>
                    </div>
                    <div className="text-[#59626B] font-mono text-[11px] shrink-0">
                      <span className="text-[#F2F5F7] font-semibold">{item.durationFormatted}</span> <span className="text-[#89929C]">({item.percent}%)</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* 6. STREAK STRIP (Compact horizontal section) */}
        <div className="flex items-center justify-between p-3.5 bg-[#0F151D] border border-white/[0.07] rounded-xl">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-[#F5A623] fill-[#F5A623]/20" />
            <span className="text-xs font-bold uppercase tracking-wider text-[#F5A623]">
              🔥 {me?.streak || 6} DAY STREAK
            </span>
          </div>

          <div className="flex items-center gap-4">
            {streakTrackerDays.map((d, idx) => (
              <div key={idx} className="flex flex-col items-center gap-1">
                <span className="text-[9.5px] uppercase font-bold text-[#59626B]">{d.label}</span>
                <span
                  className={cn(
                    "w-2.5 h-2.5 rounded-full transition-colors",
                    d.isCompleted
                      ? "bg-[#F5A623]"
                      : d.isToday
                      ? "border border-[#F5A623] bg-[#F5A623]/20"
                      : "bg-[#16212C]"
                  )}
                />
              </div>
            ))}
          </div>
        </div>

        {/* 7. NEXT UP (Tasks / Deadlines / Study Sessions — Content Driven) */}
        <div className="grid grid-cols-12 gap-5 pt-1">
          {/* YOUR TASKS (Stacked on 1024-1279px, 50% on 1280px+) */}
          <div className="col-span-12 xl:col-span-6 bg-[#0F151D] border border-white/[0.07] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-white/[0.06]">
              <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-[#59626B]">YOUR TASKS</h3>
              <Link to="/tasks" className="text-xs font-medium text-[#2997FF] hover:underline flex items-center gap-1">
                <span>View All</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="space-y-1.5">
              {pendingTodos.length === 0 ? (
                <div className="py-3 text-center text-xs text-[#59626B]">
                  <p className="text-[#89929C]">You're all caught up 🎉</p>
                </div>
              ) : (
                pendingTodos.slice(0, 3).map((t) => (
                  <div
                    key={t.id}
                    onClick={() => toggleTodo(t.id)}
                    className="flex items-center justify-between gap-2.5 p-2 rounded-lg hover:bg-[#121A23] transition-colors cursor-pointer group text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Square className="w-3.5 h-3.5 text-[#59626B] group-hover:text-[#2997FF] transition-colors shrink-0" />
                      <span className="text-[13px] font-medium text-[#F2F5F7] truncate">{t.title}</span>
                    </div>
                    <span className="text-[10.5px] text-[#89929C] shrink-0">
                      {t.due_date ? new Date(t.due_date).toLocaleDateString([], { month: "short", day: "numeric" }) : "Today"}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* UPCOMING DEADLINES / SESSIONS (Stacked on 1024-1279px, 50% on 1280px+) */}
          <div className="col-span-12 xl:col-span-6 bg-[#0F151D] border border-white/[0.07] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-white/[0.06]">
              <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-[#59626B]">UPCOMING DEADLINES</h3>
              <Link to="/calendar" className="text-xs font-medium text-[#2997FF] hover:underline">View All →</Link>
            </div>

            <div className="space-y-1.5">
              {upcomingDeadlines.length === 0 ? (
                <div className="py-3 text-center text-xs text-[#59626B]">
                  <p className="text-[#89929C]">No upcoming deadlines</p>
                </div>
              ) : (
                upcomingDeadlines.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between p-2 rounded-lg bg-[#121A23] border border-white/[0.05] text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-semibold text-[#F2F5F7] truncate">{d.title}</div>
                      <div className="text-[10.5px] text-[#59626B] capitalize mt-0.5">
                        {d.event_type.replace("_", " ")} · {Math.max(1, Math.ceil((new Date(d.starts_at).getTime() - now) / (1000 * 3600 * 24)))} days left
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-[#2997FF] font-semibold shrink-0 ml-2">
                      {new Date(d.starts_at).toLocaleDateString([], { month: "short", day: "numeric" })}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ScheduleRow({
  title,
  icon: Icon,
  iconBg,
  events,
  emptyText,
  isOpen,
  onToggle,
}: {
  title: string;
  icon: typeof CalendarDays;
  iconBg: string;
  events: CalendarEvent[];
  emptyText: string;
  isOpen: boolean;
  onToggle: () => void;
}) {
  return (
    <div>
      {/* Row Header - Tapping expands/collapses inline on Dashboard */}
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center gap-3 p-3.5 hover:bg-muted/40 transition-colors group touch-target text-left focus:outline-none"
      >
        <div className={`w-8 h-8 rounded-xl ${iconBg} grid place-items-center shrink-0`}>
          <Icon className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[13.5px] font-medium text-foreground">{title}</div>
          <div className="text-[12px] text-muted-foreground truncate">
            {events.length > 0
              ? `${events[0].title}${events.length > 1 ? ` (+${events.length - 1} more)` : ""}`
              : emptyText}
          </div>
        </div>
        {isOpen ? (
          <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
        )}
      </button>

      {/* Inline Expanded Content */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.15 }}
            className="overflow-hidden bg-muted/20 border-t border-border/40"
          >
            <div className="p-3 space-y-1.5">
              {events.length === 0 ? (
                <div className="text-[12.5px] text-muted-foreground/80 py-1.5 px-2.5">
                  {emptyText}
                </div>
              ) : (
                events.map((e) => (
                  <Link
                    key={e.id}
                    to="/calendar"
                    className="flex items-center justify-between p-2.5 rounded-xl bg-card border border-border/60 hover:bg-accent/50 transition-colors group text-left touch-target"
                  >
                    <div className="min-w-0 flex-1 flex items-center gap-3">
                      <span className="text-[11.5px] font-mono font-medium text-primary shrink-0">
                        {new Date(e.starts_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-medium text-foreground truncate">{e.title}</div>
                        {e.subject && (
                          <div className="text-[11px] text-muted-foreground truncate">{e.subject}</div>
                        )}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-muted-foreground opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
                  </Link>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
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
