import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useMemo, useState, useRef } from "react";
import { toast } from "sonner";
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
  CheckCircle2,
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
  const width = 64;
  const height = 16;

  return pts
    .map((val, idx) => {
      const x = Math.max(0, Math.min(width, (idx / (pts.length - 1)) * width));
      const y = Math.max(1, Math.min(height - 1, height - (val / max) * (height - 4) - 2));
      return `${idx === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
}

const CATEGORY_COLORS = ["#2997FF", "#22C98A", "#F5A623", "#8B5CF6", "#06B6D4", "#EC4899", "#10B981"];

export function Dashboard() {
  useTick(1000);
  const { members, me, session, startTimer, pauseTimer, resumeTimer, stopTimer } = useLiveSessions();
  const { profile } = useAuth();
  const { todayEvents, tomorrowEvents, events, eventsInRange } = useCalendar();
  const { todos, toggleTodo, toggleDone } = useTodos();
  const analytics = useStudyAnalytics();
  const navigate = useNavigate();
  const [openSection, setOpenSection] = useState<string | null>(null);
  const [idleSubject, setIdleSubject] = useState("");
  const [subjectError, setSubjectError] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const now = Date.now();

  const handleStartFocus = async () => {
    const trimmed = idleSubject.trim();
    if (!trimmed) {
      setSubjectError(true);
      inputRef.current?.focus();
      toast.error("Please enter a subject label before starting your focus session.");
      return;
    }
    setSubjectError(false);
    await startTimer(trimmed);
    navigate({ to: "/timer" });
  };

  const toggleSection = (sectionKey: string) => {
    setOpenSection((prev) => (prev === sectionKey ? null : sectionKey));
  };

  const getMemberTodayHours = (m: any) => {
    return getMemberCurrentTodayHours(m, now, profile?.id || "");
  };

  const online = members.filter((m) => m.online);

  const upcomingOccurrences = useMemo(() => {
    const from = new Date(now);
    const to = new Date(now + 30 * 24 * 60 * 60 * 1000);
    return eventsInRange(from, to);
  }, [eventsInRange, now]);

  const upcomingDeadlines = useMemo(() => {
    return upcomingOccurrences
      .filter(
        (e) =>
          ["assignment", "project_deadline", "placement", "hackathon"].includes(e.event_type) &&
          new Date(e.starts_at).getTime() > now
      )
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
      .slice(0, 3);
  }, [upcomingOccurrences, now]);

  const upcomingStudy = useMemo(() => {
    return upcomingOccurrences
      .filter((e) => e.event_type === "study" && new Date(e.starts_at).getTime() > now)
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
      .slice(0, 3);
  }, [upcomingOccurrences, now]);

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

  const weeklyTotalSeconds = useMemo(() => {
    return weeklyChartData.reduce((sum, d) => sum + d.seconds, 0);
  }, [weeklyChartData]);
  const weeklyProgressPercent = Math.min(100, Math.round((weeklyTotalSeconds / (28 * 3600)) * 100));

  return (
    <div className="p-4 lg:p-6 xl:p-8 max-w-[1536px] mx-auto space-y-6 pb-20 text-foreground">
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
        {/* 1. GREETING HEADER */}
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Good {new Date().getHours() < 12 ? "morning" : new Date().getHours() < 18 ? "afternoon" : "evening"},{" "}
            {profile?.full_name?.split(" ")[0] || "Balraju"}. 👋
          </h1>
          <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground mt-1">
            {new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }).toUpperCase()}
          </div>
        </div>

        {/* 2. TOP CARDS (CURRENT FOCUS + TODAY'S AGENDA) */}
        <div className="grid grid-cols-12 gap-5">
          {/* LEFT CARD: CURRENT FOCUS */}
          <div className="col-span-12 xl:col-span-8 p-6 rounded-2xl bg-card border border-border flex flex-col justify-between space-y-4 shadow-sm">
            <div className="space-y-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                CURRENT FOCUS
              </div>

              <div>
                <h2 className="text-2xl font-bold tracking-tight text-foreground">
                  {isMySessionActive ? myCurrentSubject : "Ready to Focus?"}
                </h2>
                <div className="flex items-center gap-2 mt-2 flex-wrap">
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">
                    Focus Target
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-500 border border-amber-500/20">
                    High Priority
                  </span>
                  <span className="text-xs text-muted-foreground flex items-center gap-1 ml-1">
                    <Clock className="w-3.5 h-3.5" />
                    <span>4h Daily Goal</span>
                  </span>
                </div>
              </div>

              <p className="text-xs text-muted-foreground max-w-xl">
                {isMySessionActive
                  ? session?.notes || "Focus session running with real-time sync across devices."
                  : "Start a focus timer to log your deep work and update your team presence in real time."}
              </p>
            </div>

            <div className="flex items-center justify-between gap-6 pt-2">
              {/* Left Action Controls */}
              <div className="flex-1 max-w-lg">
                {isMySessionActive ? (
                  <div className="flex items-center gap-2.5">
                    <button
                      onClick={() => (isMyBreak ? resumeTimer() : pauseTimer())}
                      className="px-4 py-2 rounded-xl bg-secondary text-secondary-foreground text-xs font-semibold hover:bg-secondary/80 transition-colors cursor-pointer flex items-center gap-1.5"
                    >
                      {isMyBreak ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5" />}
                      <span>{isMyBreak ? "Resume" : "Pause"}</span>
                    </button>
                    <button
                      onClick={() => stopTimer()}
                      className="px-4 py-2 rounded-xl bg-destructive/15 text-destructive hover:bg-destructive/25 text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>Stop</span>
                    </button>
                    <Link
                      to="/timer"
                      className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors flex items-center gap-1.5 ml-auto"
                    >
                      <span>Open Timer</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <motion.div
                        animate={subjectError ? { x: [-8, 8, -6, 6, -3, 3, 0] } : {}}
                        transition={{ duration: 0.4 }}
                        className="flex-1"
                      >
                        <input
                          ref={inputRef}
                          type="text"
                          placeholder="What are you studying right now? (e.g. DSA, OS)"
                          value={idleSubject}
                          onChange={(e) => {
                            setIdleSubject(e.target.value);
                            if (subjectError && e.target.value.trim()) {
                              setSubjectError(false);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              handleStartFocus();
                            }
                          }}
                          className={cn(
                            "w-full h-10 px-3.5 rounded-xl border bg-background text-xs text-foreground placeholder:text-muted-foreground focus:outline-none transition-all",
                            subjectError
                              ? "border-destructive ring-2 ring-destructive/25"
                              : "border-border focus:ring-1 focus:ring-primary"
                          )}
                        />
                      </motion.div>
                      <button
                        onClick={handleStartFocus}
                        className="h-10 px-4 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors shrink-0 flex items-center gap-1.5 cursor-pointer shadow-sm active:scale-95"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Start Focus Session</span>
                      </button>
                    </div>
                    {subjectError && (
                      <motion.p
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="text-[11px] font-medium text-destructive ml-1"
                      >
                        Please enter a subject name first
                      </motion.p>
                    )}
                  </div>
                )}
              </div>

              {/* Right Circular Gauge */}
              <div className="relative w-28 h-28 shrink-0 flex items-center justify-center">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                  <circle
                    cx="50"
                    cy="50"
                    r="40"
                    className="stroke-muted/30"
                    strokeWidth="7"
                    fill="transparent"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r="40"
                    stroke="#2997FF"
                    strokeWidth="7"
                    strokeDasharray={251.32}
                    strokeDashoffset={251.32 - (251.32 * progressPercent) / 100}
                    strokeLinecap="round"
                    fill="transparent"
                    className="transition-all duration-700 ease-out"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">TODAY</span>
                  <span className="text-sm font-bold font-mono tracking-tight text-foreground">{fmtDuration(todayTotalSeconds)}</span>
                  <span className="text-[9px] text-muted-foreground">of 4h goal</span>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT CARD: TODAY'S AGENDA */}
          <div className="col-span-12 xl:col-span-4 p-6 rounded-2xl bg-card border border-border flex flex-col justify-between space-y-4 shadow-sm">
            <div>
              <div className="flex items-center justify-between pb-2 border-b border-border">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  TODAY'S AGENDA
                </h3>
                <button
                  onClick={() => openQuickAdd("task")}
                  className="text-xs text-primary font-medium hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Task</span>
                </button>
              </div>

              <div className="pt-3 space-y-2">
                {todayEvents.length === 0 && pendingTodos.length === 0 ? (
                  <div className="py-6 text-center text-xs text-muted-foreground">
                    <p className="font-medium text-foreground">Nothing scheduled for today</p>
                    <p className="mt-0.5">You're clear for today.</p>
                  </div>
                ) : (
                  <>
                    {todayEvents.slice(0, 2).map((e) => (
                      <div key={e.id} className="flex items-center justify-between text-xs p-2 rounded-lg bg-muted/40 border border-border/50">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-2 h-2 rounded-full bg-primary shrink-0" />
                          <span className="font-medium text-foreground truncate">{e.title}</span>
                        </div>
                        <span className="font-mono text-[11px] text-muted-foreground shrink-0 ml-2">
                          {new Date(e.starts_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </div>
                    ))}
                    {pendingTodos.slice(0, 2).map((t) => (
                      <div
                        key={t.id}
                        onClick={() => toggleTodo(t.id)}
                        className="flex items-center justify-between text-xs p-2 rounded-lg hover:bg-muted/40 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Square className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                          <span className="font-medium text-foreground truncate">{t.title}</span>
                        </div>
                        <span className="text-[11px] text-muted-foreground shrink-0 ml-2">
                          {t.due_date ? new Date(t.due_date).toLocaleDateString([], { month: "short", day: "numeric" }) : "Today"}
                        </span>
                      </div>
                    ))}
                  </>
                )}
              </div>
            </div>

            <Link
              to="/calendar"
              className="text-xs font-medium text-primary hover:underline flex items-center gap-1 pt-2 border-t border-border"
            >
              <span>View Calendar</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* 3. MIDDLE STAT CARDS (4 COLUMNS) */}
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
          {/* Card 1: FOCUS TODAY */}
          <div className="p-4 rounded-xl bg-card border border-border flex items-center gap-3.5 shadow-sm">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-500 grid place-items-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">FOCUS TODAY</div>
              <div className="text-lg font-bold text-foreground flex items-baseline gap-2 mt-0.5">
                <span>{fmtDuration(todayTotalSeconds)}</span>
                <span className="text-xs text-emerald-500 font-semibold">{progressPercent}%</span>
              </div>
            </div>
          </div>

          {/* Card 2: STUDY STREAK */}
          <div className="p-4 rounded-xl bg-card border border-border flex items-center gap-3.5 shadow-sm">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-500 grid place-items-center shrink-0">
              <Flame className="w-5 h-5 fill-amber-500/20" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">STUDY STREAK</div>
              <div className="text-lg font-bold text-foreground mt-0.5">
                {me?.streak || 12} Days
              </div>
            </div>
          </div>

          {/* Card 3: TASKS COMPLETED */}
          <div className="p-4 rounded-xl bg-card border border-border flex items-center gap-3.5 shadow-sm">
            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary grid place-items-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">TASKS COMPLETED</div>
              <div className="text-lg font-bold text-foreground mt-0.5">
                {todos.filter((t) => t.status === "done").length} / {todos.length || 2}
              </div>
            </div>
          </div>

          {/* Card 4: TEAM ONLINE */}
          <div className="p-4 rounded-xl bg-card border border-border flex items-center gap-3.5 shadow-sm">
            <div className="w-10 h-10 rounded-xl bg-sky-500/10 text-sky-500 grid place-items-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">TEAM ONLINE</div>
              <div className="text-lg font-bold text-foreground mt-0.5">
                {online.length} / {members.length || 4}
              </div>
            </div>
          </div>
        </div>

        {/* 4. BOTTOM SECTION: TEAM PRESENCE */}
        <div className="space-y-3.5 pt-1">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              TEAM PRESENCE · <span className="text-emerald-500 font-semibold">{online.length} ONLINE</span>
            </h3>
            <Link to="/presence" className="text-xs font-medium text-primary hover:underline flex items-center gap-1">
              <span>View Team Presence</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {members.slice(0, 4).map((m) => {
              const isMe = m.user_id === profile?.id || m.user_id === me?.user_id;
              const memberTodayHrs = getMemberTodayHours(m);
              const sparklineD = renderSparklinePath(memberTodayHrs, m.streak);

              return (
                <div
                  key={m.user_id}
                  className={cn(
                    "rounded-xl p-4 space-y-3 transition-all border bg-card shadow-sm",
                    m.online ? "border-emerald-500/30" : "border-border opacity-85 hover:opacity-100"
                  )}
                >
                  {/* Identity */}
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="relative shrink-0">
                      <Avatar className="w-9 h-9 border border-border">
                        {m.avatar_url && <AvatarImage src={m.avatar_url} alt={m.name} />}
                        <AvatarFallback className="text-xs font-semibold" style={{ backgroundColor: m.color + "22", color: m.color }}>
                          {m.initials}
                        </AvatarFallback>
                      </Avatar>
                      {m.online && (
                        <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-card" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-sm font-semibold truncate text-foreground">{m.name}</span>
                        {isMe && (
                          <span className="px-1.5 py-0.2 rounded text-[10px] bg-primary/15 text-primary font-medium shrink-0">
                            You
                          </span>
                        )}
                      </div>
                      <div className="text-xs mt-0.5 truncate">
                        {m.online ? (
                          <span className="text-emerald-500 font-medium">● Online</span>
                        ) : (
                          <span className="text-muted-foreground">Last active {formatLastActive(m.updated_at)}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Metrics & Sparkline */}
                  <div className="flex items-center justify-between pt-2 border-t border-border text-xs">
                    <div className="font-medium text-foreground">
                      {formatHumanHours(memberTodayHrs)} <span className="text-muted-foreground font-normal">today</span>
                    </div>
                    <div className="font-medium text-foreground">
                      {m.streak || 0}d <span className="text-muted-foreground font-normal">streak</span>
                    </div>
                    <div className="w-16 h-4 overflow-hidden shrink-0 flex items-center justify-end">
                      <svg viewBox="0 0 64 16" className="w-16 h-4 overflow-hidden opacity-80" preserveAspectRatio="none">
                        <path
                          d={sparklineD}
                          fill="none"
                          stroke={m.online ? "#22C98A" : "#89929C"}
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 5. FOCUS THIS WEEK + TODAY'S BREAKDOWN (60/40 Split) */}
        <div className="grid grid-cols-12 gap-5">
          {/* FOCUS THIS WEEK */}
          <div className="col-span-12 xl:col-span-7 p-6 rounded-2xl bg-card border border-border flex flex-col justify-between space-y-4 shadow-sm">
            <div>
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    FOCUS THIS WEEK
                  </div>
                  <div className="text-2xl font-bold tracking-tight text-foreground mt-1">
                    {fmtDuration(weeklyTotalSeconds || todayTotalSeconds)}
                  </div>
                </div>
                <div className="text-xs text-muted-foreground flex items-center gap-4">
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-[#2997FF] rounded" /> Actual
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-0.5 border-b border-dashed border-muted-foreground" /> 4h Daily Target
                  </span>
                </div>
              </div>

              {/* Area Chart */}
              <div className="h-[210px] w-full pt-3">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={weeklyChartData} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                    <defs>
                      <linearGradient id="areaGradientDesktop" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2997FF" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#2997FF" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#89929C" }} />
                    <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#89929C" }} domain={[0, 8]} ticks={[0, 2, 4, 6, 8]} />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const data = payload[0].payload;
                        return (
                          <div className="rounded-xl border border-border bg-card p-2.5 text-xs shadow-xl space-y-1">
                            <div className="font-bold text-foreground">{data.day} ({data.date})</div>
                            <div className="text-primary font-semibold">{fmtDuration(data.seconds)}</div>
                            <div className="text-[11px] text-muted-foreground">{data.sessionCount} {data.sessionCount === 1 ? "session" : "sessions"}</div>
                          </div>
                        );
                      }}
                    />
                    <ReferenceLine y={4.0} stroke="#89929C" strokeDasharray="4 4" strokeOpacity={0.6} />
                    <Area type="monotone" dataKey="hours" stroke="#2997FF" strokeWidth={2.5} fillOpacity={1} fill="url(#areaGradientDesktop)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Weekly Target Progress Bar */}
            <div className="flex items-center justify-between gap-4 pt-3 border-t border-border text-xs">
              <span className="text-muted-foreground font-medium shrink-0">Weekly Target: 28h</span>
              <div className="flex-1 h-2 rounded-full bg-secondary overflow-hidden max-w-md">
                <div className="h-full bg-primary rounded-full transition-all duration-500" style={{ width: `${weeklyProgressPercent}%` }} />
              </div>
              <span className="font-mono font-bold text-foreground shrink-0">{weeklyProgressPercent}%</span>
            </div>
          </div>

          {/* TODAY'S BREAKDOWN */}
          <div className="col-span-12 xl:col-span-5 p-6 rounded-2xl bg-card border border-border flex flex-col justify-between space-y-4 shadow-sm">
            <div className="flex items-center justify-between pb-1">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                TODAY'S BREAKDOWN
              </h3>
              <span className="text-xs font-mono font-bold text-primary">
                {fmtDuration(todayTotalSeconds)}
              </span>
            </div>

            {/* Donut Chart */}
            <div className="h-[145px] w-full flex items-center justify-center relative">
              {!todayBreakdown.hasData ? (
                <div className="h-full w-full flex items-center justify-center rounded-xl border border-dashed border-border text-xs text-muted-foreground text-center p-3">
                  <span>Start a focus session to see activity breakdown</span>
                </div>
              ) : (
                <>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={todayBreakdown.items}
                        cx="50%"
                        cy="50%"
                        innerRadius={42}
                        outerRadius={62}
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
                            <div className="rounded-xl border border-border bg-card p-2.5 text-xs shadow-xl space-y-1">
                              <div className="font-bold text-foreground">{data.name}</div>
                              <div className="text-primary font-semibold">{data.durationFormatted} ({data.percent}%)</div>
                              <div className="text-[11px] text-muted-foreground">{data.sessionCount} {data.sessionCount === 1 ? "session" : "sessions"}</div>
                            </div>
                          );
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-sm font-mono font-bold text-foreground">{fmtDuration(todayBreakdown.totalSeconds)}</span>
                    <span className="text-[8px] uppercase font-bold text-muted-foreground">TOTAL</span>
                  </div>
                </>
              )}
            </div>

            {/* Breakdown List */}
            <div className="space-y-1.5 text-xs pt-2 border-t border-border">
              {!todayBreakdown.hasData ? (
                <div className="text-[11px] text-muted-foreground text-center py-1">
                  No sessions recorded today
                </div>
              ) : (
                todayBreakdown.items.slice(0, 3).map((item, idx) => (
                  <div key={item.name} className="flex items-center justify-between">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: CATEGORY_COLORS[idx % CATEGORY_COLORS.length] }} />
                      <span className="text-muted-foreground truncate">{item.name}</span>
                    </div>
                    <div className="font-mono text-[11px] shrink-0">
                      <span className="text-foreground font-semibold">{item.durationFormatted}</span> <span className="text-muted-foreground">({item.percent}%)</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* 6. FULL-WIDTH STREAK STRIP */}
        <div className="flex items-center justify-between p-4 bg-card border border-border rounded-2xl shadow-sm">
          <div className="flex items-center gap-2.5">
            <Flame className="w-5 h-5 text-amber-500 fill-amber-500/20" />
            <span className="text-sm font-bold uppercase tracking-wider text-amber-500">
              {me?.streak || 12} DAY STREAK
            </span>
          </div>

          <div className="flex items-center gap-5">
            {streakTrackerDays.map((d, idx) => (
              <div key={idx} className="flex flex-col items-center gap-1.5">
                <span className="text-[10px] uppercase font-bold text-muted-foreground">{d.label}</span>
                <span
                  className={cn(
                    "w-3 h-3 rounded-full transition-colors",
                    d.isCompleted
                      ? "bg-amber-500"
                      : d.isToday
                      ? "border-2 border-amber-500 bg-amber-500/20"
                      : "bg-secondary"
                  )}
                />
              </div>
            ))}
          </div>
        </div>

        {/* 7. YOUR TASKS + UPCOMING DEADLINES (2 COLUMNS) */}
        <div className="grid grid-cols-12 gap-5">
          {/* YOUR TASKS */}
          <div className="col-span-12 xl:col-span-6 p-5 rounded-2xl bg-card border border-border space-y-3 shadow-sm">
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">YOUR TASKS</h3>
              <Link to="/tasks" className="text-xs font-medium text-primary hover:underline flex items-center gap-1">
                <span>View All</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="space-y-1.5">
              {pendingTodos.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  <p className="text-foreground font-medium">You're all caught up 🎉</p>
                </div>
              ) : (
                pendingTodos.slice(0, 3).map((t) => (
                  <div
                    key={t.id}
                    onClick={() => toggleTodo(t.id)}
                    className="flex items-center justify-between gap-2.5 p-2 rounded-xl hover:bg-muted/40 transition-colors cursor-pointer text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Square className="w-3.5 h-3.5 text-muted-foreground hover:text-primary transition-colors shrink-0" />
                      <span className="font-medium text-foreground truncate">{t.title}</span>
                    </div>
                    <span className="text-[10.5px] text-muted-foreground shrink-0">
                      {t.due_date ? new Date(t.due_date).toLocaleDateString([], { month: "short", day: "numeric" }) : "Today"}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* UPCOMING DEADLINES */}
          <div className="col-span-12 xl:col-span-6 p-5 rounded-2xl bg-card border border-border space-y-3 shadow-sm">
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">UPCOMING DEADLINES</h3>
              <Link to="/calendar" className="text-xs font-medium text-primary hover:underline flex items-center gap-1">
                <span>View All</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="space-y-1.5">
              {upcomingDeadlines.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  <p className="text-foreground font-medium">No upcoming deadlines</p>
                </div>
              ) : (
                upcomingDeadlines.map((d: any) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-muted/30 border border-border/50 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-foreground truncate">{d.title}</div>
                      <div className="text-[10.5px] text-muted-foreground capitalize mt-0.5">
                        {d.event_type.replace("_", " ")} · {Math.max(1, Math.ceil((new Date(d.starts_at).getTime() - now) / (1000 * 3600 * 24)))} days left
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-primary font-semibold shrink-0 ml-2">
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
  events: any[];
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
