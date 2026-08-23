import { useState, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  Play,
  Pause,
  Square,
  ChevronRight,
  Clock,
  Activity,
  Flame,
  CheckCircle2,
  Users,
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
import { type LiveStatus, useLiveSessions } from "@/lib/live-sessions";
import { formatHumanHours } from "@/lib/analytics-engine";
import { cn } from "@/lib/utils";

const CATEGORY_COLORS = ["#2997FF", "#22C98A", "#F5A623", "#8B5CF6", "#06B6D4", "#EC4899", "#10B981"];

const STATUS_BADGE_MAP: Record<
  LiveStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  studying: {
    label: "STUDYING",
    badgeClass: "bg-status-studying/15 text-status-studying border-status-studying/20",
    dotClass: "bg-status-studying",
  },
  break: {
    label: "ON BREAK",
    badgeClass: "bg-status-break/15 text-status-break border-status-break/20",
    dotClass: "bg-status-break",
  },
  paused: {
    label: "PAUSED",
    badgeClass: "bg-status-break/15 text-status-break border-status-break/20",
    dotClass: "bg-status-break",
  },
  coding: {
    label: "CODING",
    badgeClass: "bg-status-coding/15 text-status-coding border-status-coding/20",
    dotClass: "bg-status-coding",
  },
  reading: {
    label: "READING",
    badgeClass: "bg-status-reading/15 text-status-reading border-status-reading/20",
    dotClass: "bg-status-reading",
  },
  online: {
    label: "ONLINE",
    badgeClass: "bg-status-studying/15 text-status-studying border-status-studying/20",
    dotClass: "bg-status-studying",
  },
  offline: {
    label: "OFFLINE",
    badgeClass: "bg-status-offline/15 text-status-offline border-status-offline/20",
    dotClass: "bg-status-offline",
  },
};

function fmtDuration(seconds: number): string {
  if (seconds <= 0) return "0m";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function PersonalActivityHero({ className }: { className?: string }) {
  const {
    status,
    isSessionActive,
    isBreak,
    currentSubject,
    currentSession,
    todayTotalSeconds,
    todaySessionCount,
    startTimer,
    pauseTimer,
    resumeTimer,
    stopTimer,
  } = useDashboardPersonalActivity();

  const { members, me } = useLiveSessions();
  const online = members.filter((m) => m.online);

  const statusConfig = STATUS_BADGE_MAP[status] ?? STATUS_BADGE_MAP.studying;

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
  };

  const progressPercent = Math.min(100, Math.round((todayTotalSeconds / (4 * 3600)) * 100)); // 4h target

  return (
    <DashboardCard
      title="Personal Focus Command"
      icon={<Activity className="w-4 h-4 text-primary" />}
      badge={
        isSessionActive ? (
          <span
            className={cn(
              "px-2 py-0.5 rounded-full text-[10px] font-bold border flex items-center gap-1",
              statusConfig.badgeClass
            )}
          >
            <span
              className={cn(
                "w-1.5 h-1.5 rounded-full",
                statusConfig.dotClass,
                !isBreak && "animate-pulse"
              )}
            />
            {statusConfig.label}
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
      className={cn("h-full flex flex-col justify-between", className)}
    >
      <div className="flex flex-col justify-between h-full space-y-4">
        {/* Main interactive area */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5 flex-1">
          {/* Focus controls and subject info */}
          <div className="flex-1 space-y-2.5 w-full">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                {isSessionActive ? currentSubject : "Ready to Focus?"}
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5 max-w-md">
                {isSessionActive
                  ? currentSession?.notes || "Live focus session synchronized across devices in real time."
                  : "Track deep work sessions, log milestones, and broadcast presence to your workspace."}
              </p>
            </div>

            {isSessionActive ? (
              <div className="flex items-center gap-2.5 pt-1 flex-wrap">
                <button
                  onClick={() => (isBreak ? resumeTimer() : pauseTimer())}
                  className="px-3.5 py-1.5 rounded-xl bg-secondary text-secondary-foreground text-xs font-semibold hover:bg-secondary/80 transition-colors cursor-pointer flex items-center gap-1.5 shadow-xs"
                >
                  {isBreak ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5" />}
                  <span>{isBreak ? "Resume" : "Pause"}</span>
                </button>
                <button
                  onClick={() => stopTimer()}
                  className="px-3.5 py-1.5 rounded-xl bg-destructive/15 text-destructive hover:bg-destructive/25 text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 shadow-xs"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Stop & Save</span>
                </button>
                <Link
                  to="/timer"
                  className="px-3.5 py-1.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors flex items-center gap-1.5 shadow-xs"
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
          <div className="relative w-24 h-24 sm:w-26 sm:h-26 shrink-0 flex items-center justify-center self-center sm:self-auto">
            <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
              <circle
                cx="50"
                cy="50"
                r="40"
                className="stroke-muted/50"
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
              <span className="text-[10px] font-bold uppercase tracking-wider text-foreground/70">TODAY</span>
              <span className="text-sm sm:text-base font-bold font-mono tracking-tight text-foreground">
                {formatHumanHours(todayTotalSeconds / 3600)}
              </span>
              <span className="text-[10px] text-foreground/75 font-mono font-semibold">{progressPercent}%</span>
            </div>
          </div>
        </div>

        {/* Folded Inline Stat Strip (Single Row, high legibility Tier 2) */}
        <div className="pt-3 border-t border-border/60 grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 text-xs">
          {/* Focus Today */}
          <div className="flex items-center gap-1.5 min-w-0">
            <Clock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <div className="min-w-0 truncate">
              <span className="text-[11px] uppercase font-semibold text-foreground/70 mr-1">Focus:</span>
              <span className="font-mono font-bold text-foreground tabular-nums text-xs">{fmtDuration(todayTotalSeconds)}</span>
              <span className="text-emerald-500 text-[11px] font-semibold ml-1">({progressPercent}%)</span>
            </div>
          </div>

          {/* Study Streak */}
          <div className="flex items-center gap-1.5 min-w-0">
            <Flame className="w-3.5 h-3.5 text-amber-500 fill-amber-500/20 shrink-0" />
            <div className="min-w-0 truncate">
              <span className="text-[11px] uppercase font-semibold text-foreground/70 mr-1">Streak:</span>
              <span className="font-mono font-bold text-foreground tabular-nums text-xs">{me?.streak || 12}d</span>
            </div>
          </div>

          {/* Sessions Today */}
          <div className="flex items-center gap-1.5 min-w-0">
            <CheckCircle2 className="w-3.5 h-3.5 text-primary shrink-0" />
            <div className="min-w-0 truncate">
              <span className="text-[11px] uppercase font-semibold text-foreground/70 mr-1">Sessions:</span>
              <span className="font-mono font-bold text-foreground tabular-nums text-xs">{todaySessionCount}</span>
            </div>
          </div>

          {/* Team Online */}
          <div className="flex items-center gap-1.5 min-w-0">
            <Users className="w-3.5 h-3.5 text-sky-500 shrink-0" />
            <div className="min-w-0 truncate">
              <span className="text-[11px] uppercase font-semibold text-foreground/70 mr-1">Team:</span>
              <span className="font-mono font-bold text-foreground tabular-nums text-xs">{online.length}/{members.length || 1} online</span>
            </div>
          </div>
        </div>
      </div>
    </DashboardCard>
  );
}

export function CombinedActivitySessionsCard({ className }: { className?: string }) {
  const {
    todayTotalSeconds,
    recentSessions,
    activityDistribution,
    hasDistributionData,
    loading,
  } = useDashboardPersonalActivity();

  const hasAnyData = hasDistributionData || recentSessions.length > 0;

  return (
    <DashboardCard
      title="Activity Distribution & Recent Sessions"
      icon={<PieChartIcon className="w-4 h-4 text-primary" />}
      action={
        <Link
          to="/analytics"
          className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-0.5"
        >
          <span>View Analytics</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </Link>
      }
      className={className}
    >
      {loading ? (
        <DashboardCardSkeleton lines={3} />
      ) : !hasAnyData ? (
        <div className="py-6 flex flex-col items-center justify-center text-center rounded-xl border border-dashed border-border/70 bg-muted/15 px-3">
          <Clock className="w-5 h-5 text-muted-foreground/40 mb-1.5" />
          <p className="text-xs font-semibold text-foreground">No study sessions recorded today</p>
          <p className="text-[11px] text-muted-foreground mt-0.5 max-w-sm">
            Start a focus session above to see your category distribution and recent history.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          {/* Left Half: Donut Chart & Breakdown */}
          <div className="md:col-span-6 md:border-r border-border/50 md:pr-6 space-y-2.5">
            <div className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
              Today's Breakdown
            </div>
            {!hasDistributionData ? (
              <div className="py-4 text-center text-xs text-muted-foreground">
                No active categories yet today
              </div>
            ) : (
              <div className="flex items-center gap-4">
                <div className="h-[110px] w-[110px] shrink-0 relative">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={activityDistribution}
                        cx="50%"
                        cy="50%"
                        innerRadius={30}
                        outerRadius={46}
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
                            <div className="rounded-xl border border-border bg-card p-2 text-xs shadow-xl space-y-0.5">
                              <div className="font-bold text-foreground">{data.name}</div>
                              <div className="text-primary font-semibold tabular-nums">{data.durationFormatted} ({data.percent}%)</div>
                            </div>
                          );
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-xs font-mono font-bold text-foreground tabular-nums">
                      {formatHumanHours(todayTotalSeconds / 3600)}
                    </span>
                    <span className="text-[7px] uppercase font-bold text-muted-foreground">TOTAL</span>
                  </div>
                </div>

                <div className="flex-1 min-w-0 space-y-1.5 text-xs">
                  {activityDistribution.slice(0, 3).map((item, idx) => (
                    <div key={item.name} className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: CATEGORY_COLORS[idx % CATEGORY_COLORS.length] }}
                        />
                        <span className="text-muted-foreground truncate">{item.name}</span>
                      </div>
                      <span className="font-mono text-[11px] tabular-nums shrink-0 font-medium text-foreground">
                        {item.durationFormatted} <span className="text-muted-foreground font-normal">({item.percent}%)</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right Half: Recent Sessions List */}
          <div className="md:col-span-6 space-y-2">
            <div className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground flex items-center justify-between">
              <span>Recent Completed Sessions</span>
              <span className="font-normal lowercase text-[10px] text-muted-foreground">last {recentSessions.slice(0, 3).length}</span>
            </div>
            {recentSessions.length === 0 ? (
              <div className="py-4 text-center text-xs text-muted-foreground">
                Completed focus sessions will appear here
              </div>
            ) : (
              <div className="space-y-1.5">
                {recentSessions.slice(0, 3).map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between p-2 rounded-lg bg-muted/30 border border-border/40 text-xs hover:bg-muted/50 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-foreground truncate">{s.subject}</div>
                      <div className="text-[10px] text-muted-foreground">
                        {new Date(s.started_at).toLocaleDateString([], { month: "short", day: "numeric" })} · {new Date(s.started_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </div>
                    </div>
                    <span className="font-mono text-[11px] font-bold text-primary shrink-0 ml-2 tabular-nums">
                      {formatHumanHours(s.focus_seconds / 3600)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </DashboardCard>
  );
}

export function PersonalActivityBlock() {
  return (
    <div className="space-y-4">
      <PersonalActivityHero />
      <CombinedActivitySessionsCard />
    </div>
  );
}

