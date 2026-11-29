import { useState, useRef, useEffect } from "react";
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
  Plus,
  Pencil,
  X,
} from "lucide-react";
import { SessionEditorDialog, SessionEditorItem } from "@/components/hive/session-editor-dialog";
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { DashboardCard } from "../common/dashboard-card";
import { DashboardCardSkeleton } from "../common/dashboard-skeleton";
import { useDashboardPersonalActivity, type RecentSessionItem } from "../hooks/use-dashboard-personal-activity";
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

interface RecentSessionCardProps {
  session: RecentSessionItem;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  onEdit: (session: RecentSessionItem) => void;
}

const ACTION_WIDTH = 72;

function RecentSessionCard({ session, isOpen, onOpen, onClose, onEdit }: RecentSessionCardProps) {
  const [dragX, setDragX] = useState<number | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const isSwipingHorizontallyRef = useRef(false);
  const hasDeterminedDirectionRef = useRef(false);

  const currentOffset = dragX !== null ? dragX : isOpen ? -ACTION_WIDTH : 0;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    startPosRef.current = { x: e.clientX, y: e.clientY };
    isSwipingHorizontallyRef.current = false;
    hasDeterminedDirectionRef.current = false;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!startPosRef.current) return;
    const deltaX = e.clientX - startPosRef.current.x;
    const deltaY = e.clientY - startPosRef.current.y;

    if (!hasDeterminedDirectionRef.current) {
      if (Math.abs(deltaY) > 8 && Math.abs(deltaY) > Math.abs(deltaX)) {
        // Natural vertical scroll takes precedence
        startPosRef.current = null;
        hasDeterminedDirectionRef.current = true;
        return;
      }
      if (Math.abs(deltaX) > 8 && Math.abs(deltaX) > Math.abs(deltaY)) {
        isSwipingHorizontallyRef.current = true;
        hasDeterminedDirectionRef.current = true;
        try {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        } catch {}
      }
    }

    if (isSwipingHorizontallyRef.current) {
      const baseOffset = isOpen ? -ACTION_WIDTH : 0;
      const newOffset = Math.max(-ACTION_WIDTH, Math.min(0, baseOffset + deltaX));
      setDragX(newOffset);
    }
  };

  const finishGesture = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isSwipingHorizontallyRef.current && dragX !== null) {
      if (dragX < -36) {
        onOpen();
      } else {
        onClose();
      }
    }
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}
    startPosRef.current = null;
    isSwipingHorizontallyRef.current = false;
    hasDeterminedDirectionRef.current = false;
    setDragX(null);
  };

  return (
    <div className="session-card-container relative overflow-hidden rounded-lg bg-muted/20 border border-border/40 select-none group">
      {/* Revealed Edit Action */}
      <div
        className={cn(
          "absolute right-0 top-0 bottom-0 session-card-swipe-action flex items-center justify-end z-0 transition-opacity duration-150",
          isOpen || (dragX !== null && dragX < -4) ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none invisible"
        )}
        aria-hidden={!isOpen}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
            onEdit(session);
          }}
          onFocus={onOpen}
          tabIndex={isOpen ? 0 : -1}
          className="w-[72px] h-full bg-primary hover:bg-primary/90 text-primary-foreground flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          title="Edit session"
          aria-label={`Edit session for ${session.subject}`}
        >
          <Pencil className="w-3.5 h-3.5" />
          <span>Edit</span>
        </button>
      </div>

      {/* Foreground sliding card */}
      <div
        tabIndex={0}
        role="button"
        aria-label={`${session.subject}, ${formatHumanHours(session.focus_seconds / 3600)}. Swipe left to reveal Edit, or press Enter to edit.`}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onEdit(session);
          } else if (e.key === "ArrowLeft") {
            e.preventDefault();
            onOpen();
          } else if (e.key === "ArrowRight") {
            e.preventDefault();
            onClose();
          }
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishGesture}
        onPointerCancel={finishGesture}
        style={{
          transform: `translateX(${currentOffset}px)`,
        }}
        className={cn(
          "relative z-10 flex items-center justify-between p-2 rounded-lg bg-card text-xs shadow-xs session-card-foreground select-none focus:outline-none focus-visible:ring-1 focus-visible:ring-primary",
          dragX !== null && "swiping"
        )}
      >
        <div className="min-w-0 flex-1 pr-2">
          <div className="flex items-center gap-1 font-semibold text-foreground truncate">
            <span className="truncate">{session.subject}</span>
            {session.edited_at && (
              <span
                className="inline-flex items-center text-[9px] font-medium uppercase tracking-wider text-muted-foreground bg-muted/80 px-1 py-0.2 rounded border border-border/60 shrink-0 select-none"
                title={`Edited on ${new Date(session.edited_at).toLocaleString()}`}
              >
                Edited
              </span>
            )}
          </div>
          <div className="text-[10px] text-muted-foreground truncate">
            {new Date(session.started_at).toLocaleDateString([], { month: "short", day: "numeric" })} · {new Date(session.started_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 ml-2 min-w-[48px] justify-end">
          <span className="font-mono text-[11px] font-bold text-primary tabular-nums">
            {formatHumanHours(session.focus_seconds / 3600)}
          </span>
        </div>
      </div>
    </div>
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

  const [editorOpen, setEditorOpen] = useState(false);
  const [selectedSession, setSelectedSession] = useState<SessionEditorItem | null>(null);
  const [swipedSessionId, setSwipedSessionId] = useState<string | null>(null);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [hintDismissed, setHintDismissed] = useState(() => {
    try {
      return localStorage.getItem("roost_swipe_edit_hint_dismissed") === "1";
    } catch {
      return false;
    }
  });

  // Tapping outside an open session row closes it naturally
  useEffect(() => {
    if (!swipedSessionId) return;
    const handleOutside = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest?.(".session-card-container")) {
        setSwipedSessionId(null);
      }
    };
    document.addEventListener("pointerdown", handleOutside);
    return () => document.removeEventListener("pointerdown", handleOutside);
  }, [swipedSessionId]);

  const dismissHint = () => {
    setHintDismissed(true);
    try {
      localStorage.setItem("roost_swipe_edit_hint_dismissed", "1");
    } catch {}
  };

  const hasAnyData = hasDistributionData || recentSessions.length > 0;

  return (
    <>
      <DashboardCard
        title="Activity Distribution & Recent Sessions"
        icon={<PieChartIcon className="w-4 h-4 text-primary" />}
        action={
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                setSelectedSession(null);
                setEditorOpen(true);
              }}
              className="text-xs text-primary hover:text-primary/80 font-medium flex items-center gap-1 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log session</span>
            </button>
            <Link
              to="/analytics"
              className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-0.5"
            >
              <span>View Analytics</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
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
              Start a focus session above or log a completed session to see your category distribution and recent history.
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
                          onMouseEnter={(_, index) => setHoveredIndex(index)}
                          onMouseLeave={() => setHoveredIndex(null)}
                        >
                          {activityDistribution.map((_, index) => (
                            <Cell
                              key={`cell-${index}`}
                              fill={CATEGORY_COLORS[index % CATEGORY_COLORS.length]}
                              opacity={hoveredIndex === null || hoveredIndex === index ? 1 : 0.45}
                              className="transition-opacity duration-150 outline-none"
                            />
                          ))}
                        </Pie>
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none transition-all">
                      <span className="text-xs font-mono font-bold text-foreground tabular-nums">
                        {hoveredIndex !== null && activityDistribution[hoveredIndex]
                          ? activityDistribution[hoveredIndex].durationFormatted
                          : formatHumanHours(todayTotalSeconds / 3600)}
                      </span>
                      <span className="text-[7.5px] uppercase font-bold text-muted-foreground truncate max-w-[62px] text-center px-0.5">
                        {hoveredIndex !== null && activityDistribution[hoveredIndex]
                          ? activityDistribution[hoveredIndex].name
                          : "TOTAL"}
                      </span>
                    </div>
                  </div>

                  <div className="flex-1 min-w-0 space-y-1.5 text-xs">
                    {activityDistribution.slice(0, 3).map((item, idx) => {
                      const isHovered = hoveredIndex === idx;
                      return (
                        <div
                          key={item.name}
                          onMouseEnter={() => setHoveredIndex(idx)}
                          onMouseLeave={() => setHoveredIndex(null)}
                          className={cn(
                            "flex items-center justify-between gap-1 p-1 rounded-md transition-colors cursor-default",
                            isHovered && "bg-muted/40"
                          )}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={cn("w-2 h-2 rounded-full shrink-0 transition-transform", isHovered && "scale-125")}
                              style={{ backgroundColor: CATEGORY_COLORS[idx % CATEGORY_COLORS.length] }}
                            />
                            <span className={cn("text-muted-foreground truncate", isHovered && "text-foreground font-medium")}>{item.name}</span>
                          </div>
                          <span className="font-mono text-[11px] tabular-nums shrink-0 font-medium text-foreground">
                            {item.durationFormatted} <span className="text-muted-foreground font-normal">({item.percent}%)</span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Right Half: Recent Sessions List */}
            <div className="md:col-span-6 space-y-2">
              <div className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground flex items-center justify-between">
                <span>Recent Completed Sessions</span>
                {recentSessions.length > 0 && (
                  <span className="font-normal lowercase text-[10px] text-muted-foreground">last {recentSessions.slice(0, 3).length}</span>
                )}
              </div>
              {!hintDismissed && recentSessions.length > 0 && (
                <div className="flex items-center justify-between text-[11px] text-muted-foreground bg-muted/30 px-2.5 py-1 rounded-md border border-border/30">
                  <div className="flex items-center gap-1.5">
                    <Pencil className="w-3 h-3 text-primary/70 shrink-0" />
                    <span>Swipe a session to edit</span>
                  </div>
                  <button
                    onClick={dismissHint}
                    className="text-muted-foreground hover:text-foreground p-0.5 rounded hover:bg-muted transition-colors cursor-pointer"
                    aria-label="Dismiss hint"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
              {recentSessions.length === 0 ? (
                <div className="py-4 text-center text-xs text-muted-foreground">
                  Completed focus sessions will appear here
                </div>
              ) : (
                <div className="space-y-1.5">
                  {recentSessions.slice(0, 3).map((s) => (
                    <RecentSessionCard
                      key={s.id}
                      session={s}
                      isOpen={swipedSessionId === s.id}
                      onOpen={() => setSwipedSessionId(s.id)}
                      onClose={() => {
                        if (swipedSessionId === s.id) setSwipedSessionId(null);
                      }}
                      onEdit={(session) => {
                        setSelectedSession({
                          id: session.id,
                          subject: session.subject,
                          started_at: session.started_at,
                          focus_seconds: session.focus_seconds,
                          edited_at: session.edited_at,
                        });
                        setEditorOpen(true);
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </DashboardCard>

      <SessionEditorDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        session={selectedSession}
      />
    </>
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

