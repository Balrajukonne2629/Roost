import { useState, useRef } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  Play,
  Pause,
  Square,
  ChevronRight,
  Clock,
  Activity,
  History,
  PieChart as PieChartIcon,
} from "lucide-react";
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { DashboardCard } from "../common/dashboard-card";
import { DashboardCardSkeleton } from "../common/dashboard-skeleton";
import { useDashboardPersonalActivity } from "../hooks/use-dashboard-personal-activity";
import { formatHumanHours } from "@/lib/analytics-engine";
import { cn } from "@/lib/utils";

const CATEGORY_COLORS = ["#2997FF", "#22C98A", "#F5A623", "#8B5CF6", "#06B6D4", "#EC4899", "#10B981"];

export function PersonalActivityBlock() {
  const {
    isSessionActive,
    isBreak,
    currentSubject,
    inFlightSeconds,
    currentSession,
    todayTotalSeconds,
    todaySessionCount,
    recentSessions,
    activityDistribution,
    hasDistributionData,
    loading,
    startTimer,
    pauseTimer,
    resumeTimer,
    stopTimer,
  } = useDashboardPersonalActivity();

  const navigate = useNavigate();
  const [idleSubject, setIdleSubject] = useState("");
  const [subjectError, setSubjectError] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleStart = async () => {
    const trimmed = idleSubject.trim();
    if (!trimmed) {
      setSubjectError(true);
      inputRef.current?.focus();
      toast.error("Please enter a subject name before starting.");
      return;
    }
    setSubjectError(false);
    await startTimer(trimmed);
    navigate({ to: "/timer" });
  };

  const progressPercent = Math.min(100, Math.round((todayTotalSeconds / (4 * 3600)) * 100)); // 4h target

  return (
    <div className="space-y-4">
      {/* 1. TOP HERO FOCUS CARD */}
      <DashboardCard
        title="Personal Focus Command"
        icon={<Activity className="w-4 h-4 text-primary" />}
        badge={
          isSessionActive ? (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              {isBreak ? "PAUSED" : "ACTIVE SESSION"}
            </span>
          ) : null
        }
        action={
          <Link
            to="/timer"
            className="text-xs text-primary font-medium hover:underline flex items-center gap-0.5"
          >
            <span>Timer</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        }
      >
        <div className="flex flex-col md:flex-row items-center justify-between gap-6">
          {/* Focus controls and subject info */}
          <div className="flex-1 space-y-3 w-full">
            <div>
              <h2 className="text-xl md:text-2xl font-bold tracking-tight text-foreground">
                {isSessionActive ? currentSubject : "Ready to Focus?"}
              </h2>
              <p className="text-xs text-muted-foreground mt-1 max-w-md">
                {isSessionActive
                  ? currentSession?.notes || "Live focus session synchronized across devices in real time."
                  : "Track deep work sessions, log milestones, and broadcast presence to your workspace."}
              </p>
            </div>

            {isSessionActive ? (
              <div className="flex items-center gap-2.5 pt-1">
                <button
                  onClick={() => (isBreak ? resumeTimer() : pauseTimer())}
                  className="px-4 py-2 rounded-xl bg-secondary text-secondary-foreground text-xs font-semibold hover:bg-secondary/80 transition-colors cursor-pointer flex items-center gap-1.5 shadow-xs"
                >
                  {isBreak ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5" />}
                  <span>{isBreak ? "Resume" : "Pause"}</span>
                </button>
                <button
                  onClick={() => stopTimer()}
                  className="px-4 py-2 rounded-xl bg-destructive/15 text-destructive hover:bg-destructive/25 text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 shadow-xs"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Stop & Save</span>
                </button>
                <Link
                  to="/timer"
                  className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors flex items-center gap-1.5 ml-auto shadow-xs"
                >
                  <span>Focus Room</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            ) : (
              <div className="space-y-1.5 pt-1 max-w-md">
                <div className="flex items-center gap-2">
                  <input
                    ref={inputRef}
                    type="text"
                    placeholder="Subject or task (e.g. Algorithms, GATE Prep)"
                    value={idleSubject}
                    onChange={(e) => {
                      setIdleSubject(e.target.value);
                      if (subjectError && e.target.value.trim()) setSubjectError(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleStart();
                    }}
                    className={cn(
                      "flex-1 h-9 px-3 rounded-xl border bg-background text-xs text-foreground placeholder:text-muted-foreground focus:outline-none transition-all",
                      subjectError
                        ? "border-destructive ring-2 ring-destructive/25"
                        : "border-border focus:ring-1 focus:ring-primary"
                    )}
                  />
                  <button
                    onClick={handleStart}
                    className="h-9 px-4 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors shrink-0 flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Start Focus</span>
                  </button>
                </div>
                {subjectError && (
                  <p className="text-[11px] font-medium text-destructive ml-1">
                    Please enter a subject name first
                  </p>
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
              <span className="text-sm font-bold font-mono tracking-tight text-foreground">
                {formatHumanHours(todayTotalSeconds / 3600)}
              </span>
              <span className="text-[9px] text-muted-foreground">{todaySessionCount} {todaySessionCount === 1 ? "session" : "sessions"}</span>
            </div>
          </div>
        </div>
      </DashboardCard>

      {/* 2. ACTIVITY DISTRIBUTION & RECENT SESSIONS (2 COLUMNS) */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
        {/* Activity Distribution Chart */}
        <DashboardCard
          title="Activity Distribution"
          icon={<PieChartIcon className="w-4 h-4 text-primary" />}
          className="md:col-span-6"
        >
          {loading ? (
            <DashboardCardSkeleton lines={3} />
          ) : !hasDistributionData ? (
            <div className="py-8 flex flex-col items-center justify-center text-center rounded-xl border border-dashed border-border/70 bg-muted/20 px-3">
              <PieChartIcon className="w-6 h-6 text-muted-foreground/40 mb-1.5" />
              <p className="text-xs font-semibold text-foreground">No study sessions today</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Log a focus session to see subject breakdown.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="h-[140px] w-full flex items-center justify-center relative">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={activityDistribution}
                      cx="50%"
                      cy="50%"
                      innerRadius={38}
                      outerRadius={58}
                      paddingAngle={3}
                      dataKey="value"
                    >
                      {activityDistribution.map((_, index) => (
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
                            <div className="text-primary font-semibold">
                              {data.durationFormatted} ({data.percent}%)
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {data.sessionCount} {data.sessionCount === 1 ? "session" : "sessions"}
                            </div>
                          </div>
                        );
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-xs font-mono font-bold text-foreground">
                    {formatHumanHours(todayTotalSeconds / 3600)}
                  </span>
                  <span className="text-[8px] uppercase font-bold text-muted-foreground">TOTAL</span>
                </div>
              </div>

              {/* Legend List */}
              <div className="space-y-1 text-xs pt-1 border-t border-border/60">
                {activityDistribution.slice(0, 3).map((item, idx) => (
                  <div key={item.name} className="flex items-center justify-between">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: CATEGORY_COLORS[idx % CATEGORY_COLORS.length] }}
                      />
                      <span className="text-muted-foreground truncate">{item.name}</span>
                    </div>
                    <div className="font-mono text-[11px] shrink-0">
                      <span className="text-foreground font-semibold">{item.durationFormatted}</span>{" "}
                      <span className="text-muted-foreground">({item.percent}%)</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </DashboardCard>

        {/* Recent Sessions List */}
        <DashboardCard
          title="Recent Sessions"
          icon={<History className="w-4 h-4 text-primary" />}
          className="md:col-span-6"
          action={
            <Link
              to="/analytics"
              className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-0.5"
            >
              <span>History</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          }
        >
          {loading ? (
            <DashboardCardSkeleton lines={3} />
          ) : recentSessions.length === 0 ? (
            <div className="py-8 flex flex-col items-center justify-center text-center rounded-xl border border-dashed border-border/70 bg-muted/20 px-3">
              <Clock className="w-6 h-6 text-muted-foreground/40 mb-1.5" />
              <p className="text-xs font-semibold text-foreground">No recent sessions</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Completed focus sessions will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {recentSessions.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-muted/30 border border-border/50 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-foreground truncate">{s.subject}</div>
                    <div className="text-[10px] text-muted-foreground mt-0.5">
                      {new Date(s.started_at).toLocaleDateString([], {
                        month: "short",
                        day: "numeric",
                      })}{" "}
                      at{" "}
                      {new Date(s.started_at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </div>
                  </div>
                  <span className="font-mono text-[11px] font-bold text-primary shrink-0 ml-2">
                    {formatHumanHours(s.focus_seconds / 3600)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </DashboardCard>
      </div>
    </div>
  );
}
