import { useState, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  Play,
  Pause,
  Square,
  ChevronRight,
  Clock,
  Target,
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
import { formatHumanHours } from "@/lib/analytics-engine";
import { cn } from "@/lib/utils";

const CATEGORY_COLORS = ["#2997FF", "#22C98A", "#F5A623", "#8B5CF6", "#06B6D4", "#EC4899", "#10B981"];

function formatHms(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(sec)}`;
}

function fmtDuration(seconds: number): string {
  if (seconds <= 0) return "0m";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function PersonalActivityHero({ className }: { className?: string }) {
  const {
    isSessionActive,
    isBreak,
    currentSubject,
    inFlightSeconds,
    todayTotalSeconds,
    startTimer,
    pauseTimer,
    resumeTimer,
    stopTimer,
  } = useDashboardPersonalActivity();

  const [idleSubject, setIdleSubject] = useState("");
  const [subjectError, setSubjectError] = useState(false);
  const [isStopping, setIsStopping] = useState(false);
  const isStoppingRef = useRef(false);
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

  const handleStop = async () => {
    if (isStoppingRef.current || isStopping) return;
    isStoppingRef.current = true;
    setIsStopping(true);
    try {
      await stopTimer();
      toast.success("Session completed and saved");
    } catch (err) {
      console.error("[PersonalActivityHero] Stop error:", err);
      toast.error("Failed to persist study session");
    } finally {
      isStoppingRef.current = false;
      setIsStopping(false);
    }
  };

  return (
    <section
      className={cn(
        "rounded-2xl bg-card border border-border/80 p-4 sm:p-5 shadow-xs flex flex-col justify-between transition-colors",
        className
      )}
    >
      {/* ─── 1. 3-ZONE HEADER ─── */}
      <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-3">
        {/* Left: Focus brand */}
        <div className="flex items-center gap-1.5 font-semibold text-foreground text-sm shrink-0">
          <Target className="w-4 h-4 text-primary shrink-0" />
          <span>Focus</span>
        </div>

        {/* Center: Today total focus */}
        <div className="text-xs text-muted-foreground truncate text-center flex-1 px-1">
          Today · <span className="font-medium text-foreground">{fmtDuration(todayTotalSeconds)}</span>
        </div>

        {/* Right: Live / Paused / Ready badge */}
        <div className="shrink-0">
          {isSessionActive ? (
            isBreak ? (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border bg-status-break/10 text-status-break border-status-break/20 flex items-center gap-1">
                <Pause className="w-2.5 h-2.5 fill-current" />
                PAUSED
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border bg-status-studying/10 text-status-studying border-status-studying/20 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-status-studying animate-pulse" />
                LIVE
              </span>
            )
          ) : (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-muted/50 text-muted-foreground border-border/50">
              READY
            </span>
          )}
        </div>
      </div>

      {/* ─── 2. CARD BODY (ACTIVE vs IDLE) ─── */}
      {isSessionActive ? (
        <div className="space-y-4 pt-3 sm:pt-4">
          {/* Subject */}
          <div>
            <h2 className="text-lg sm:text-xl font-bold tracking-tight text-foreground truncate">
              {currentSubject}
            </h2>
          </div>

          {/* Active Timer Display */}
          <div className="space-y-0.5">
            <div className="font-mono text-3xl sm:text-4xl font-bold tracking-tight text-foreground tabular-nums">
              {formatHms(inFlightSeconds)}
            </div>
            <div className="text-xs text-muted-foreground font-medium">
              {isBreak ? "Session paused" : "Current session"}
            </div>
          </div>

          {/* Controls on ONE compact row */}
          <div className="flex items-center gap-2 pt-1">
            <button
              onClick={() => (isBreak ? resumeTimer() : pauseTimer())}
              className={cn(
                "flex-1 h-10 px-4 rounded-xl font-semibold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs active:scale-[0.98]",
                isBreak
                  ? "bg-primary text-primary-foreground hover:bg-primary/90"
                  : "bg-secondary text-secondary-foreground hover:bg-secondary/80 border border-border/40"
              )}
            >
              {isBreak ? (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Resume</span>
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pause</span>
                </>
              )}
            </button>

            <button
              onClick={handleStop}
              disabled={isStopping}
              className="h-10 px-4 rounded-xl font-semibold text-xs bg-destructive/10 text-destructive border border-destructive/20 hover:bg-destructive/20 transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-xs disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98] shrink-0"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>{isStopping ? "Saving…" : "Stop"}</span>
            </button>
          </div>

          {/* Open Timer Navigation Link */}
          <div className="flex justify-end pt-1">
            <Link
              to="/timer"
              className="text-xs text-muted-foreground hover:text-foreground font-medium flex items-center gap-1 transition-colors py-0.5"
            >
              <span>Open timer</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-3.5 pt-3 sm:pt-4">
          <div className="space-y-1.5">
            <label className="text-xs sm:text-sm font-semibold text-foreground block">
              What are you focusing on?
            </label>
            <div className="relative">
              <input
                ref={inputRef}
                type="text"
                placeholder="e.g. Operating Systems, DSA, GATE Prep…"
                value={idleSubject}
                onChange={(e) => {
                  setIdleSubject(e.target.value);
                  if (subjectError && e.target.value.trim()) setSubjectError(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleStart();
                }}
                className={cn(
                  "w-full h-10 px-3 rounded-xl border bg-background text-xs sm:text-sm text-foreground placeholder:text-muted-foreground focus:outline-none transition-all shadow-xs",
                  subjectError
                    ? "border-destructive ring-2 ring-destructive/25"
                    : "border-border focus:ring-1 focus:ring-primary"
                )}
              />
            </div>
            {subjectError && (
              <p className="text-[11px] font-medium text-destructive ml-1">
                Please enter a subject name first
              </p>
            )}
          </div>

          {/* Start Button */}
          <div>
            <button
              onClick={handleStart}
              className="w-full h-10 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-xs active:scale-[0.98]"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Start focus</span>
            </button>
          </div>

          {/* Open Timer Navigation Link */}
          <div className="flex justify-end pt-1">
            <Link
              to="/timer"
              className="text-xs text-muted-foreground hover:text-foreground font-medium flex items-center gap-1 transition-colors py-0.5"
            >
              <span>Open timer</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      )}
    </section>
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

