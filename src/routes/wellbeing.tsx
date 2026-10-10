import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, TrendingUp, BarChart3, Target, AlertCircle, Plus, Pencil, Trash2, CheckCircle2 } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from "recharts";
import { useStudyAnalytics, type WindowStats, type StudyAnalytics } from "@/lib/study-analytics";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/wellbeing")({
  head: () => ({
    meta: [
      { title: "Study Wellbeing · Roost" },
      { name: "description", content: "Track study time analytics, weekly focus charts, monthly heatmaps, and study goals." },
    ],
  }),
  component: WellbeingPage,
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtDuration(seconds: number): string {
  if (seconds <= 0) return "0m";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

/** Format seconds as a decimal hours value for the Y-axis */
function toHours(seconds: number) {
  return Math.round((seconds / 3600) * 10) / 10;
}

type Period = "today" | "yesterday" | "last7days" | "thisMonth";

const PERIODS: { key: Period; label: string }[] = [
  { key: "today",     label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "last7days", label: "Last 7 Days" },
  { key: "thisMonth", label: "This Month" },
];

const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_SHORT  = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const MONTH_NAMES = ["January","February","March","April","May","June",
                     "July","August","September","October","November","December"];

// ─── Monthly focus hook (heatmap data) ───────────────────────────────────────

interface MonthDay {
  date: string;          // "YYYY-MM-DD"
  dayOfMonth: number;
  seconds: number;
  sessionCount: number;
  isToday: boolean;
  isEmpty: boolean;      // filler cell before month start
}

function buildMonthlyWeeks(now: Date, map: Map<string, { seconds: number; count: number }>): MonthDay[][] {
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const firstDow = monthStart.getDay(); // 0=Sun

  const allCells: MonthDay[] = [];
  // Leading empty cells
  for (let i = 0; i < firstDow; i++) {
    allCells.push({ date: "", dayOfMonth: 0, seconds: 0, sessionCount: 0, isToday: false, isEmpty: true });
  }
  // Actual days
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const agg = map.get(dateStr);
    allCells.push({
      date: dateStr,
      dayOfMonth: d,
      seconds: agg?.seconds ?? 0,
      sessionCount: agg?.count ?? 0,
      isToday: dateStr === todayStr,
      isEmpty: false,
    });
  }

  // Split into weeks
  const w: MonthDay[][] = [];
  for (let i = 0; i < allCells.length; i += 7) w.push(allCells.slice(i, i + 7));
  // Pad last row
  while (w.length > 0 && w[w.length - 1].length < 7) {
    w[w.length - 1].push({ date: "", dayOfMonth: 0, seconds: 0, sessionCount: 0, isToday: false, isEmpty: true });
  }

  return w;
}

function useMonthlyFocus(): { weeks: MonthDay[][]; hasData: boolean; loading: boolean; monthLabel: string; rawMonthSessions: any[] } {
  const { user } = useAuth();
  const [weeks, setWeeks] = useState<MonthDay[][]>(() => buildMonthlyWeeks(new Date(), new Map()));
  const [rawMonthSessions, setRawMonthSessions] = useState<any[]>([]);
  const [hasData, setHasData] = useState(false);
  const [loading, setLoading] = useState(true);
  const abortRef2 = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!user) { setLoading(false); return; }
    abortRef2.current?.abort();
    const ctrl = new AbortController();
    abortRef2.current = ctrl;
    setLoading(true);

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthEnd   = new Date(now.getFullYear(), now.getMonth() + 1, 1);

    supabase
      .from("study_sessions")
      .select("id, user_id, subject, focus_seconds, started_at, activity_id, study_activities(name)")
      .eq("user_id", user.id)
      .gte("started_at", monthStart.toISOString())
      .lt("started_at", monthEnd.toISOString())
      .then(({ data: rows, error }) => {
        if (ctrl.signal.aborted) return;
        if (error) { setLoading(false); return; }

        const rowsList = rows ?? [];
        setRawMonthSessions(rowsList);

        // Aggregate by local date
        const map = new Map<string, { seconds: number; count: number }>();
        for (const r of rowsList) {
          const d = new Date(r.started_at);
          const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
          const ex = map.get(key);
          if (ex) { ex.seconds += r.focus_seconds ?? 0; ex.count++; }
          else map.set(key, { seconds: r.focus_seconds ?? 0, count: 1 });
        }

        setWeeks(buildMonthlyWeeks(now, map));
        setHasData(map.size > 0);
        setLoading(false);
      });

    return () => ctrl.abort();
  }, [user?.id]);

  const now = new Date();
  return { weeks, hasData, loading, monthLabel: `${MONTH_NAMES[now.getMonth()]} ${now.getFullYear()}`, rawMonthSessions };
}

function intensityClass(seconds: number): string {
  if (seconds <= 0)       return "bg-muted/40 text-muted-foreground/60 border border-border/20";
  if (seconds < 3600)     return "bg-primary/20 text-primary font-semibold border border-primary/20";
  if (seconds < 7200)     return "bg-primary/50 text-primary-foreground font-semibold";
  return "bg-primary text-primary-foreground font-bold";
}

// ─── Daily focus hook (chart data + raw sessions for drill-down) ──────────────

interface DayPoint { day: string; date: string; seconds: number; isToday: boolean }

function build7DayPoints(todayLocal: Date, map: Map<string, number>): DayPoint[] {
  const points: DayPoint[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(todayLocal);
    d.setDate(d.getDate() - i);
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    points.push({
      day: DAY_LABELS[d.getDay()],
      date: dateStr,
      seconds: map.get(dateStr) ?? 0,
      isToday: i === 0,
    });
  }
  return points;
}

function useDailyFocus(): { data: DayPoint[]; rawSessions: any[]; loading: boolean } {
  const { user } = useAuth();
  const [data, setData] = useState<DayPoint[]>(() => {
    const now = new Date();
    return build7DayPoints(new Date(now.getFullYear(), now.getMonth(), now.getDate()), new Map());
  });
  const [rawSessions, setRawSessions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!user) { setLoading(false); return; }
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);

    const now = new Date();
    const todayLocal = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const since = new Date(todayLocal);
    since.setDate(since.getDate() - 6);

    supabase
      .from("study_sessions")
      .select("id, user_id, subject, focus_seconds, started_at, activity_id, study_activities(name)")
      .eq("user_id", user.id)
      .gte("started_at", since.toISOString())
      .then(({ data: rows, error }) => {
        if (ctrl.signal.aborted) return;
        if (error) { setLoading(false); return; }

        const rowsList = rows ?? [];
        setRawSessions(rowsList);

        const map = new Map<string, number>();
        for (const r of rowsList) {
          const d = new Date(r.started_at);
          const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
          map.set(key, (map.get(key) ?? 0) + (r.focus_seconds ?? 0));
        }

        setData(build7DayPoints(todayLocal, map));
        setLoading(false);
      });

    return () => ctrl.abort();
  }, [user?.id]);

  return { data, rawSessions, loading };
}

// ─── Custom tooltip ───────────────────────────────────────────────────────────

function FocusTooltip({ active, payload, label }: { active?: boolean; payload?: { value: number }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  const seconds = Math.round((payload[0].value ?? 0) * 3600);
  return (
    <div className="rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl">
      <div className="font-medium mb-0.5">{label}</div>
      <div className="text-muted-foreground">{seconds > 0 ? fmtDuration(seconds) : "No sessions"}</div>
    </div>
  );
}

// ─── Unified Focus Visualizer Card with View Toggle & Day Drill-Down ───────────

const DRILLDOWN_COLORS = ["#2997FF", "#22C98A", "#F5A623", "#8B5CF6", "#06B6D4", "#EC4899", "#10B981"];

function FocusVisualizerCard() {
  const [viewMode, setViewMode] = useState<"chart" | "heatmap">("chart");
  const { data: dailyData, rawSessions: dailySessions, loading: dailyLoading } = useDailyFocus();
  const { weeks, hasData: monthHasData, loading: monthLoading, monthLabel, rawMonthSessions } = useMonthlyFocus();

  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [hoveredMonthCell, setHoveredMonthCell] = useState<MonthDay | null>(null);

  const activeSessions = viewMode === "chart" ? dailySessions : rawMonthSessions;

  // Default selected date: today or latest active date
  const effectiveSelectedDate = useMemo(() => {
    if (selectedDate) return selectedDate;
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }, [selectedDate]);

  // Compute breakdown for the selected day
  const dayBreakdown = useMemo(() => {
    if (!effectiveSelectedDate) {
      return { date: "", totalFocusSeconds: 0, totalSessions: 0, breakdown: [] };
    }
    const matchingSessions = activeSessions.filter((s) => {
      const sessionDate = new Date(s.started_at);
      const dateKey = `${sessionDate.getFullYear()}-${String(sessionDate.getMonth() + 1).padStart(2, "0")}-${String(sessionDate.getDate()).padStart(2, "0")}`;
      return dateKey === effectiveSelectedDate;
    });

    const subjectMap = new Map<string, { seconds: number; count: number }>();
    let totalSec = 0;

    for (const s of matchingSessions) {
      const sec = s.focus_seconds || 0;
      totalSec += sec;
      const name = s.study_activities?.name || s.subject || "Untagged";
      const ex = subjectMap.get(name);
      if (ex) {
        ex.seconds += sec;
        ex.count += 1;
      } else {
        subjectMap.set(name, { seconds: sec, count: 1 });
      }
    }

    const breakdown = Array.from(subjectMap.entries())
      .map(([name, stat]) => ({
        name,
        focusSeconds: stat.seconds,
        sessionCount: stat.count,
        percent: totalSec > 0 ? Math.round((stat.seconds / totalSec) * 100) : 0,
      }))
      .sort((a, b) => b.focusSeconds - a.focusSeconds);

    return {
      date: effectiveSelectedDate,
      totalFocusSeconds: totalSec,
      totalSessions: matchingSessions.length,
      breakdown,
    };
  }, [activeSessions, effectiveSelectedDate]);

  const selectedDayLabel = useMemo(() => {
    if (!effectiveSelectedDate) return "";
    const [y, m, d] = effectiveSelectedDate.split("-").map(Number);
    const dateObj = new Date(y, m - 1, d);
    return dateObj.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  }, [effectiveSelectedDate]);

  const hasDailyData = dailyData.some((d) => d.seconds > 0);

  return (
    <div className="hive-card p-4 space-y-4">
      {/* Header with View Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="flex items-center gap-2">
          {viewMode === "chart" ? (
            <TrendingUp className="w-4 h-4 text-primary" />
          ) : (
            <BarChart3 className="w-4 h-4 text-primary" />
          )}
          <span className="text-[13px] font-semibold text-foreground">
            {viewMode === "chart" ? "Weekly Focus Trend" : `Monthly Activity · ${monthLabel}`}
          </span>
        </div>

        <div className="flex items-center gap-1 bg-muted/60 rounded-lg p-0.5 self-start sm:self-auto border border-border/40">
          <button
            onClick={() => setViewMode("chart")}
            className={cn(
              "text-[11px] font-medium px-2.5 py-1 rounded-md transition-all",
              viewMode === "chart"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            7-Day Bar
          </button>
          <button
            onClick={() => setViewMode("heatmap")}
            className={cn(
              "text-[11px] font-medium px-2.5 py-1 rounded-md transition-all",
              viewMode === "heatmap"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            Monthly Heatmap
          </button>
        </div>
      </div>

      {/* Main Visualizer Area */}
      {viewMode === "chart" ? (
        dailyLoading ? (
          <div className="h-[140px] flex items-end gap-2 px-1">
            {[0.4, 0.7, 0.5, 0.9, 0.3, 0.6, 0.8].map((h, i) => (
              <div key={i} className="flex-1 animate-pulse rounded-sm bg-muted" style={{ height: `${h * 100}%` }} />
            ))}
          </div>
        ) : !hasDailyData ? (
          <div className="h-[140px] flex items-center justify-center rounded-md bg-muted/40 border border-dashed">
            <span className="text-[11px] text-muted-foreground">No sessions in the last 7 days</span>
          </div>
        ) : (
          <div className="h-[140px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={dailyData.map((d) => ({ ...d, hours: toHours(d.seconds) }))}
                margin={{ top: 4, right: 4, left: -28, bottom: 0 }}
                barCategoryGap="30%"
                onClick={(state) => {
                  const clickedDate = state?.activePayload?.[0]?.payload?.date;
                  if (clickedDate) {
                    setSelectedDate(clickedDate);
                  }
                }}
              >
                <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.08} strokeDasharray="3 3" />
                <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: "currentColor", opacity: 0.5 }} />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 10, fill: "currentColor", opacity: 0.5 }}
                  tickFormatter={(v) => `${v}h`}
                  width={36}
                />
                <Tooltip content={<FocusTooltip />} cursor={{ fill: "currentColor", opacity: 0.08 }} />
                <Bar dataKey="hours" radius={[3, 3, 0, 0]} className="cursor-pointer">
                  {dailyData.map((entry, i) => {
                    const isSelected = entry.date === effectiveSelectedDate;
                    return (
                      <Cell
                        key={i}
                        fill={
                          isSelected
                            ? "var(--primary)"
                            : entry.isToday
                            ? "color-mix(in srgb, var(--primary) 75%, transparent)"
                            : "color-mix(in srgb, var(--primary) 35%, transparent)"
                        }
                        stroke={isSelected ? "var(--foreground)" : "transparent"}
                        strokeWidth={isSelected ? 1.5 : 0}
                      />
                    );
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )
      ) : monthLoading ? (
        <div className="space-y-1.5 py-1">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex gap-1.5">
              {Array.from({ length: 7 }).map((_, j) => (
                <div key={j} className="flex-1 aspect-square animate-pulse rounded-sm bg-muted" />
              ))}
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {/* Day-of-week headers */}
          <div className="grid grid-cols-7 mb-1">
            {DAY_SHORT.map((d) => (
              <div key={d} className="text-[9.5px] text-muted-foreground text-center uppercase tracking-wide font-medium">
                {d}
              </div>
            ))}
          </div>

          {/* Calendar rows */}
          {weeks.map((week, wi) => (
            <div key={wi} className="grid grid-cols-7 gap-1 mb-1">
              {week.map((cell, ci) => {
                const isSelected = cell.date === effectiveSelectedDate;
                return (
                  <div
                    key={ci}
                    onClick={() => {
                      if (!cell.isEmpty && cell.date) {
                        setSelectedDate(cell.date);
                      }
                    }}
                    onMouseEnter={() => !cell.isEmpty && setHoveredMonthCell(cell)}
                    onMouseLeave={() => setHoveredMonthCell(null)}
                    className={cn(
                      "aspect-square rounded-md flex items-center justify-center text-[9px] font-semibold transition-all cursor-pointer",
                      cell.isEmpty
                        ? "bg-transparent pointer-events-none"
                        : cn(
                            intensityClass(cell.seconds),
                            isSelected && "ring-2 ring-primary ring-offset-2 ring-offset-background scale-105 z-10",
                            cell.isToday && !isSelected && "ring-1 ring-primary/60 ring-offset-1 ring-offset-background",
                            cell.seconds > 0 ? "text-primary-foreground/90 font-bold" : "text-muted-foreground/60",
                            "hover:opacity-90 hover:scale-105"
                          )
                    )}
                  >
                    {!cell.isEmpty && cell.dayOfMonth}
                  </div>
                );
              })}
            </div>
          ))}

          {/* Legend & Hover Info */}
          <div className="flex items-center justify-between pt-1 text-[10.5px]">
            <div className="text-muted-foreground truncate">
              {hoveredMonthCell ? (
                <span>
                  <strong className="text-foreground">{hoveredMonthCell.date}</strong>: {fmtDuration(hoveredMonthCell.seconds)} ({hoveredMonthCell.sessionCount} sess)
                </span>
              ) : (
                <span>Click a tile to inspect day breakdown</span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[9px] text-muted-foreground">Less</span>
              {["bg-muted/40 border border-border/30", "bg-primary/20", "bg-primary/50", "bg-primary"].map((c) => (
                <div key={c} className={cn("w-2.5 h-2.5 rounded-xs", c)} />
              ))}
              <span className="text-[9px] text-muted-foreground">More</span>
            </div>
          </div>
        </div>
      )}

      {/* Day Drill-Down Breakdown Section */}
      <div className="pt-3 border-t border-border/60 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-foreground">
            <span>{selectedDayLabel || "Selected Day"}</span>
            {effectiveSelectedDate === `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}-${String(new Date().getDate()).padStart(2, "0")}` && (
              <span className="text-[10px] px-1.5 py-0.2 rounded-md bg-primary/10 text-primary font-medium">
                Today
              </span>
            )}
          </div>
          <div className="text-[11px] font-mono text-muted-foreground tabular-nums">
            Total: <span className="font-bold text-foreground">{fmtDuration(dayBreakdown.totalFocusSeconds)}</span>
            {dayBreakdown.totalSessions > 0 && ` · ${dayBreakdown.totalSessions} session${dayBreakdown.totalSessions !== 1 ? "s" : ""}`}
          </div>
        </div>

        {dayBreakdown.breakdown.length === 0 ? (
          <div className="p-3 text-center text-xs text-muted-foreground rounded-lg bg-muted/20 border border-dashed border-border/60">
            No study sessions logged on {selectedDayLabel || "this day"}
          </div>
        ) : (
          <div className="space-y-1.5">
            {dayBreakdown.breakdown.map((item: { name: string; focusSeconds: number; sessionCount: number; percent: number }, idx: number) => (
              <div
                key={item.name}
                className="flex items-center justify-between p-2 rounded-lg bg-muted/30 border border-border/40 text-xs hover:bg-muted/50 transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: DRILLDOWN_COLORS[idx % DRILLDOWN_COLORS.length] }}
                  />
                  <span className="font-medium text-foreground truncate">{item.name}</span>
                  <span className="text-[10px] text-muted-foreground shrink-0">({item.sessionCount} sess)</span>
                </div>
                <div className="font-mono text-[11px] tabular-nums shrink-0 ml-2 font-medium text-foreground">
                  {fmtDuration(item.focusSeconds)}{" "}
                  <span className="text-muted-foreground font-normal">({item.percent}%)</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Study Goals Types ─────────────────────────────────────────────────────────

export type GoalType = "weekly" | "monthly" | "activity";

export interface StudyGoal {
  id: string;
  type: GoalType;
  name: string;
  targetHours: number;
  activityName?: string;
  createdAt: string;
}

// ─── DB row mapped to UI shape ────────────────────────────────────────────────

function rowToGoal(row: { id: string; goal_type: string; name: string; target_hours: number; activity_name: string | null; created_at: string }): StudyGoal {
  return {
    id: row.id,
    type: row.goal_type as GoalType,
    name: row.name,
    targetHours: Number(row.target_hours),
    activityName: row.activity_name ?? undefined,
    createdAt: row.created_at,
  };
}

// ─── Legacy localStorage helpers (read-only — used only for one-time migration) ──

const STORAGE_KEY = "roost_study_goals";

function readLocalGoals(): StudyGoal[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StudyGoal[]) : [];
  } catch {
    return [];
  }
}

// ─── useStudyGoals hook ───────────────────────────────────────────────────────

function useStudyGoals(userId: string | undefined) {
  const [goals, setGoals] = useState<StudyGoal[]>([]);
  const [loading, setLoading] = useState(true);

  // Load active goals from DB; run one-time migration from localStorage if needed.
  useEffect(() => {
    if (!userId) { setGoals([]); setLoading(false); return; }
    let cancelled = false;
    const migrationMarker = `roost_goals_migrated_v41_${userId}`;

    (async () => {
      const { data, error } = await supabase
        .from("study_goals")
        .select("id, goal_type, name, target_hours, activity_name, created_at")
        .eq("user_id", userId)
        .eq("status", "active")
        .order("starts_at", { ascending: true });

      if (cancelled) return;
      if (error) { console.error("study_goals fetch failed:", error); setLoading(false); return; }

      const dbGoals = (data ?? []).map(rowToGoal);

      // One-time migration: import localStorage goals if DB is empty and user migration not yet done.
      if (dbGoals.length === 0 && !localStorage.getItem(migrationMarker)) {
        const localGoals = readLocalGoals();
        if (localGoals.length > 0) {
          const inserts = localGoals.map((g) => ({
            user_id: userId,
            goal_type: g.type,
            name: g.name,
            target_hours: g.targetHours,
            activity_name: g.activityName ?? null,
            starts_at: g.createdAt,
            status: "active" as const,
          }));
          const { data: migrated } = await supabase
            .from("study_goals")
            .insert(inserts)
            .select("id, goal_type, name, target_hours, activity_name, created_at");
          localStorage.setItem(migrationMarker, "1");
          if (!cancelled) {
            setGoals((migrated ?? []).map(rowToGoal));
            setLoading(false);
          }
          return;
        }
        localStorage.setItem(migrationMarker, "1");
      } else if (dbGoals.length > 0 && !localStorage.getItem(migrationMarker)) {
        localStorage.setItem(migrationMarker, "1");
      }

      if (!cancelled) {
        setGoals(dbGoals);
        setLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [userId]);

  const createGoal = async (g: Omit<StudyGoal, "id" | "createdAt">): Promise<void> => {
    if (!userId) return;
    const { data, error } = await supabase
      .from("study_goals")
      .insert({
        user_id: userId,
        goal_type: g.type,
        name: g.name,
        target_hours: g.targetHours,
        activity_name: g.activityName ?? null,
        status: "active",
      })
      .select("id, goal_type, name, target_hours, activity_name, created_at")
      .single();
    if (error || !data) {
      console.error("createGoal failed:", error);
      throw error || new Error("No data returned");
    }
    setGoals((prev) => [...prev, rowToGoal(data)]);
  };

  // Edit = archive old record + insert new (preserves history).
  const replaceGoal = async (oldId: string, g: Omit<StudyGoal, "id" | "createdAt">): Promise<void> => {
    if (!userId) return;
    const now = new Date().toISOString();
    await supabase
      .from("study_goals")
      .update({ status: "archived", ends_at: now })
      .eq("id", oldId)
      .eq("user_id", userId);

    const { data, error } = await supabase
      .from("study_goals")
      .insert({
        user_id: userId,
        goal_type: g.type,
        name: g.name,
        target_hours: g.targetHours,
        activity_name: g.activityName ?? null,
        status: "active",
      })
      .select("id, goal_type, name, target_hours, activity_name, created_at")
      .single();
    if (error || !data) {
      console.error("replaceGoal failed:", error);
      throw error || new Error("No data returned");
    }
    setGoals((prev) => [...prev.filter((x) => x.id !== oldId), rowToGoal(data)]);
  };

  // Delete = archive (no hard delete — preserves historical intent).
  const archiveGoal = async (id: string): Promise<void> => {
    if (!userId) return;
    const now = new Date().toISOString();
    await supabase
      .from("study_goals")
      .update({ status: "archived", ends_at: now })
      .eq("id", id)
      .eq("user_id", userId);
    setGoals((prev) => prev.filter((x) => x.id !== id));
  };

  return { goals, loading: loading, createGoal, replaceGoal, archiveGoal };
}

// ─── Study Goals Card Component ───────────────────────────────────────────────

function StudyGoalsCard({ analytics }: { analytics: StudyAnalytics }) {
  const { user } = useAuth();
  const { goals, createGoal, replaceGoal, archiveGoal } = useStudyGoals(user?.id);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<StudyGoal | null>(null);

  // Form State
  const [formType, setFormType] = useState<GoalType>("weekly");
  const [formName, setFormName] = useState("");
  const [formTargetHours, setFormTargetHours] = useState("10");
  const [formActivityName, setFormActivityName] = useState("");

  const openAddDialog = () => {
    setEditingGoal(null);
    setFormType("weekly");
    setFormName("Weekly Target");
    setFormTargetHours("10");
    setFormActivityName("");
    setDialogOpen(true);
  };

  const openEditDialog = (goal: StudyGoal) => {
    setEditingGoal(goal);
    setFormType(goal.type);
    setFormName(goal.name);
    setFormTargetHours(String(goal.targetHours));
    setFormActivityName(goal.activityName || "");
    setDialogOpen(true);
  };

  const handleSave = async () => {
    const hours = parseFloat(formTargetHours);
    if (isNaN(hours) || hours <= 0) return;

    let finalName = formName.trim();
    if (!finalName) {
      if (formType === "weekly") finalName = "Weekly Target";
      else if (formType === "monthly") finalName = "Monthly Target";
      else finalName = `${formActivityName || "Activity"} Goal`;
    }

    const goalData = {
      type: formType,
      name: finalName,
      targetHours: hours,
      activityName: formType === "activity" ? formActivityName.trim() : undefined,
    };

    try {
      if (editingGoal) {
        // Archive old record and insert new one — preserves history.
        await replaceGoal(editingGoal.id, goalData);
      } else {
        await createGoal(goalData);
      }
      setDialogOpen(false);
    } catch (err: any) {
      toast.error(err?.message || "Failed to save study goal");
    }
  };

  const handleDelete = async (id: string) => {
    // Archive instead of hard delete — preserves historical intent.
    await archiveGoal(id);
  };

  // Helper to compute progress metrics for a goal
  const getGoalMetrics = (goal: StudyGoal) => {
    let currentSeconds = 0;

    if (goal.type === "weekly") {
      currentSeconds = analytics.last7days.totalFocusSeconds;
    } else if (goal.type === "monthly") {
      currentSeconds = analytics.thisMonth.totalFocusSeconds;
    } else if (goal.type === "activity") {
      const actName = (goal.activityName || "").toLowerCase();
      const match = analytics.thisMonth.activityBreakdown.find(
        (a) => a.name.toLowerCase() === actName
      );
      currentSeconds = match ? match.totalFocusSeconds : 0;
    }

    const targetSeconds = goal.targetHours * 3600;
    const pct = Math.min(100, Math.round((currentSeconds / targetSeconds) * 100));
    const remainingSeconds = Math.max(0, targetSeconds - currentSeconds);
    const isCompleted = currentSeconds >= targetSeconds;

    return { currentSeconds, targetSeconds, pct, remainingSeconds, isCompleted };
  };

  return (
    <div className="hive-card p-4 flex flex-col justify-between">
      <div>
        {/* Header */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-muted-foreground/50" />
            <span className="text-[12.5px] font-medium">Study Goals</span>
          </div>
          <Button
            onClick={openAddDialog}
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-[11px] gap-1 hover:bg-muted text-muted-foreground hover:text-foreground"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Goal</span>
          </Button>
        </div>

        {/* Content */}
        {analytics.loading ? (
          <div className="space-y-3 py-1">
            {[1, 2].map((i) => (
              <div key={i} className="space-y-2">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-2 w-full" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            ))}
          </div>
        ) : goals.length === 0 ? (
          <div className="py-8 flex flex-col items-center justify-center text-center rounded-md border border-dashed bg-muted/30 px-3">
            <Target className="w-6 h-6 text-muted-foreground/40 mb-1.5" />
            <p className="text-[12px] font-medium text-foreground/80">No study goals set</p>
            <p className="text-[11px] text-muted-foreground mt-0.5 mb-2.5">
              Set target focus hours for your week, month, or specific subjects.
            </p>
            <Button
              onClick={openAddDialog}
              variant="outline"
              size="sm"
              className="h-7 text-[11.5px] gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Goal
            </Button>
          </div>
        ) : (
          <div className="space-y-3.5">
            {goals.map((goal) => {
              const { currentSeconds, targetSeconds, pct, remainingSeconds, isCompleted } =
                getGoalMetrics(goal);

              return (
                <div
                  key={goal.id}
                  className="group relative p-2.5 rounded-lg bg-muted/40 border border-border/50 hover:border-border transition-colors"
                >
                  <div className="flex items-start justify-between gap-2 mb-1.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[12.5px] font-medium text-foreground truncate max-w-[140px]">
                          {goal.name}
                        </span>
                        <Badge
                          variant="secondary"
                          className="text-[9.5px] px-1.5 py-0 font-normal uppercase tracking-wider bg-background/80 text-muted-foreground"
                        >
                          {goal.type === "activity"
                            ? goal.activityName || "Activity"
                            : goal.type}
                        </Badge>
                      </div>
                    </div>

                    {/* Action buttons */}
                    <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={() => openEditDialog(goal)}
                        className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-background/80 transition-colors"
                        title="Edit Goal"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => handleDelete(goal.id)}
                        className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-background/80 transition-colors"
                        title="Delete Goal"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {/* Progress Bar */}
                  <div className="space-y-1 my-1.5">
                    <Progress value={pct} className="h-1.5" />
                  </div>

                  {/* Details row */}
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-0.5">
                    <span>
                      {fmtDuration(currentSeconds)} / {goal.targetHours}h
                    </span>

                    <div className="flex items-center gap-1">
                      {isCompleted ? (
                        <span className="flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="w-3 h-3" /> 100%
                        </span>
                      ) : (
                        <>
                          <span className="font-medium text-foreground/80">{pct}%</span>
                          <span>· {fmtDuration(remainingSeconds)} left</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              {editingGoal ? "Edit Study Goal" : "Add New Study Goal"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3.5 py-2 text-[13px]">
            {/* Goal Type */}
            <div className="space-y-1.5">
              <label className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
                Goal Type
              </label>
              <Select
                value={formType}
                onValueChange={(val) => {
                  const t = val as GoalType;
                  setFormType(t);
                  if (!editingGoal) {
                    if (t === "weekly") setFormName("Weekly Target");
                    else if (t === "monthly") setFormName("Monthly Target");
                    else if (t === "activity") setFormName("DSA Target");
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="weekly">Weekly Focus Hours</SelectItem>
                  <SelectItem value="monthly">Monthly Focus Hours</SelectItem>
                  <SelectItem value="activity">Activity Goal (e.g. DSA, React)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Activity Name (only if type === 'activity') */}
            {formType === "activity" && (
              <div className="space-y-1.5">
                <label className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
                  Activity Name
                </label>
                <Input
                  value={formActivityName}
                  onChange={(e) => {
                    setFormActivityName(e.target.value);
                    if (!formName || formName.endsWith("Goal") || formName.endsWith("Target")) {
                      setFormName(`${e.target.value || "Activity"} Target`);
                    }
                  }}
                  placeholder="e.g. DSA, React, Hive Academic"
                />
              </div>
            )}

            {/* Goal Name */}
            <div className="space-y-1.5">
              <label className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
                Goal Display Name
              </label>
              <Input
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g. Weekly Focus Target"
              />
            </div>

            {/* Target Hours */}
            <div className="space-y-1.5">
              <label className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
                Target Hours
              </label>
              <Input
                type="number"
                min="1"
                step="0.5"
                value={formTargetHours}
                onChange={(e) => setFormTargetHours(e.target.value)}
                placeholder="Target hours (e.g. 10)"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button size="sm" onClick={handleSave}>
              {editingGoal ? "Save Changes" : "Create Goal"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────

function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded bg-muted", className)} />;
}

// ─── Metric cell ──────────────────────────────────────────────────────────────

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[9.5px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="text-[12.5px] font-medium">{value}</div>
    </div>
  );
}

// ─── Summary card ─────────────────────────────────────────────────────────────

function StatCard({ label, stats, loading }: { label: string; stats: WindowStats; loading: boolean }) {
  return (
    <div className="hive-card p-4">
      <div className="text-[11px] uppercase tracking-wider text-muted-foreground mb-1">{label}</div>
      {loading ? (
        <div className="space-y-2 mt-2">
          <Skeleton className="h-5 w-16" />
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-3 w-20" />
        </div>
      ) : (
        <>
          <div className="text-[22px] font-semibold tracking-tight leading-none mt-1">
            {fmtDuration(stats.totalFocusSeconds)}
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5">
            <Metric label="Sessions" value={String(stats.sessionCount)} />
            <Metric label="Avg"      value={fmtDuration(stats.avgSessionSeconds)} />
            <Metric label="Longest"  value={fmtDuration(stats.longestSessionSeconds)} />
          </div>
        </>
      )}
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

function WellbeingPage() {
  const analytics = useStudyAnalytics();
  const [breakdownPeriod, setBreakdownPeriod] = useState<Period>("today");

  const breakdown = analytics[breakdownPeriod];
  const maxFocus = breakdown.activityBreakdown[0]?.totalFocusSeconds || 1;

  return (
    <div className="p-4 lg:p-6 max-w-[1400px] space-y-5">

      {/* Header */}
      <div>
        <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Personal</div>
        <h1 className="text-lg font-semibold tracking-tight mt-0.5">Study Wellbeing</h1>
      </div>

      {/* Error banner */}
      {analytics.error && (
        <div className="hive-card p-4 flex items-center gap-2.5 text-[13px] text-destructive">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {analytics.error}
        </div>
      )}

      {/* 1. Overview */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {PERIODS.map(({ key, label }) => (
          <StatCard
            key={key}
            label={label}
            stats={analytics[key]}
            loading={analytics.loading}
          />
        ))}
      </div>

      {/* 2. Activity Breakdown */}
      <div className="hive-card p-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-muted-foreground" />
            <span className="text-[13px] font-medium">Activity Breakdown</span>
          </div>
          <div className="flex items-center gap-1 bg-muted/50 rounded-md p-0.5 self-start sm:self-auto">
            {PERIODS.map(({ key, label }) => (
              <button
                key={key}
                onClick={() => setBreakdownPeriod(key)}
                className={cn(
                  "text-[11.5px] px-2.5 py-1 rounded transition-colors",
                  breakdownPeriod === key
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {analytics.loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="flex items-center gap-3">
                <Skeleton className="h-3 flex-1" />
                <Skeleton className="h-3 w-14" />
                <Skeleton className="h-3 w-10" />
              </div>
            ))}
          </div>
        ) : breakdown.activityBreakdown.length === 0 ? (
          <div className="py-10 text-center text-[12.5px] text-muted-foreground">
            No sessions recorded for this period.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead>
                <tr className="text-left border-b border-border">
                  <th className="text-[10.5px] uppercase tracking-wider text-muted-foreground font-medium pb-2 pr-4">Activity</th>
                  <th className="text-[10.5px] uppercase tracking-wider text-muted-foreground font-medium pb-2 pr-4 text-right">Focus Time</th>
                  <th className="text-[10.5px] uppercase tracking-wider text-muted-foreground font-medium pb-2 text-right">Sessions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {breakdown.activityBreakdown.map((a, i) => {
                  const pct = Math.round((a.totalFocusSeconds / maxFocus) * 100);
                  return (
                    <tr key={a.activityId ?? `untagged-${i}`}>
                      <td className="py-2.5 pr-4">
                        <div className="font-medium truncate max-w-[180px] sm:max-w-xs">{a.name}</div>
                        <div className="mt-1 h-1 bg-muted rounded-full overflow-hidden w-28 sm:w-40">
                          <div className="h-full bg-primary/60 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </td>
                      <td className="py-2.5 pr-4 text-right tabular-nums text-muted-foreground">
                        {fmtDuration(a.totalFocusSeconds)}
                      </td>
                      <td className="py-2.5 text-right tabular-nums text-muted-foreground">
                        {a.sessionCount}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 3. Bottom row: visualizer (2 cols) + goals (1 col) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className="lg:col-span-2">
          <FocusVisualizerCard />
        </div>
        <div className="lg:col-span-1">
          <StudyGoalsCard analytics={analytics} />
        </div>
      </div>

    </div>
  );
}
