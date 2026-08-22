import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { studySessionsRepository } from "@/lib/repositories/study-sessions.repository";
import { useAuth } from "@/lib/auth";
import { useLiveSessions } from "@/lib/live-sessions";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { Flame, TrendingUp, TrendingDown, CheckCircle, Lightbulb } from "lucide-react";
import {
  getMemberCurrentTodayHours,
  computeTeamAnalytics,
  computeTeamMomentum,
  computeWeeklyTrend,
  formatHumanHours,
} from "@/lib/analytics-engine";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";

export const Route = createFileRoute("/analytics")({
  head: () => ({
    meta: [
      { title: "Team Analytics · Roost" },
      { name: "description", content: "Your team's study story — momentum, contributions, consistency, and insights." },
    ],
  }),
  component: AnalyticsPage,
});

interface Row {
  id: string;
  user_id: string;
  subject: string;
  started_at: string;
  ended_at: string | null;
  focus_seconds: number;
  break_seconds: number;
}

function useTick(intervalMs = 1000) {
  const [, setT] = useState(0);
  useEffect(() => {
    const i = setInterval(() => setT((n) => n + 1), intervalMs);
    return () => clearInterval(i);
  }, [intervalMs]);
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

function AnalyticsPage() {
  useTick(1000);
  const { user, profile } = useAuth();
  const { members, teamStreak } = useLiveSessions();
  const [rows, setRows] = useState<Row[]>([]);
  const [tab, setTab] = useState<"today" | "week">("today");
  const now = Date.now();

  useEffect(() => {
    let cancelled = false;

    const fetchRows = async () => {
      const since = new Date(Date.now() - 90 * 24 * 3600 * 1000).toISOString();
      const { data } = await supabase
        .from("study_sessions")
        .select("id,user_id,subject,started_at,ended_at,focus_seconds,break_seconds")
        .gte("started_at", since)
        .order("started_at", { ascending: false });
      if (!cancelled && data) setRows(data as Row[]);
    };

    // Initial fetch
    fetchRows();

    // 1. Local repository mutation subscription (immediate freshness for local session completion)
    const unsubscribeRepo = studySessionsRepository.subscribe(() => {
      fetchRows();
    });

    // 2. Supabase Realtime channel for remote team member sessions
    const ch = supabase
      .channel("study_sessions_analytics_rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "study_sessions" }, () => {
        fetchRows();
      })
      .subscribe();

    return () => {
      cancelled = true;
      unsubscribeRepo();
      supabase.removeChannel(ch);
    };
  }, []);

  const dailyGoalHours = Math.max(
    Number(profile?.daily_goal_hours ?? 6) * Math.max(members.length, 1),
    6 * Math.max(members.length, 1)
  );

  const getMemberTodayHours = (m: any) => getMemberCurrentTodayHours(m, now, user?.id || "");

  // ── Core computations ──────────────────────────────────────────────
  const activeIds = useMemo(() => members.map((m) => m.user_id), [members]);

  const teamData = useMemo(() => computeTeamAnalytics(activeIds, rows), [rows, activeIds]);

  const todayTotal = useMemo(
    () => members.reduce((s, m) => s + getMemberTodayHours(m), 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [members, now]
  );

  const momentum = useMemo(() => computeTeamMomentum(activeIds, rows), [rows, activeIds]);

  const weeklyTrendData = useMemo(
    () => computeWeeklyTrend(activeIds, rows).map((d) => ({ ...d, Hours: Number(d.hours.toFixed(1)) })),
    [rows, activeIds]
  );

  // ── Today contributions ────────────────────────────────────────────
  const contributions = useMemo(() => {
    const dayMs = 7 * 24 * 3600 * 1000;
    const totalWeekSec = members.reduce((s, m) => {
      return s + rows.filter((r) => r.user_id === m.user_id && Date.now() - new Date(r.started_at).getTime() <= dayMs).reduce((a, r) => a + r.focus_seconds, 0);
    }, 0);

    return members
      .map((m) => {
        const todayH = getMemberTodayHours(m);
        const weekSec = rows
          .filter((r) => r.user_id === m.user_id && Date.now() - new Date(r.started_at).getTime() <= dayMs)
          .reduce((s, r) => s + r.focus_seconds, 0);
        const weekH = weekSec / 3600;
        const todayPct = todayTotal > 0 ? Math.round((todayH / todayTotal) * 100) : 0;
        const weekPct = totalWeekSec > 0 ? Math.round((weekSec / totalWeekSec) * 100) : 0;
        return { ...m, todayH, weekH, todayPct, weekPct };
      })
      .sort((a, b) => (tab === "today" ? b.todayH - a.todayH : b.weekH - a.weekH));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, members, tab, now]);

  // ── Activities (non-zero only) ─────────────────────────────────────
  const activities = useMemo(
    () =>
      teamData.activityBreakdown
        .filter((a) => a.totalFocusSeconds > 0)
        .slice(0, 6)
        .map((a) => ({ name: a.name, hours: a.totalFocusSeconds / 3600 })),
    [teamData]
  );

  // ── Heatmap (13 weeks) ─────────────────────────────────────────────
  const heatmap = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const r of rows) {
      const d = new Date(r.started_at);
      d.setHours(0, 0, 0, 0);
      const k = d.toISOString().slice(0, 10);
      if (!map.has(k)) map.set(k, new Set());
      map.get(k)!.add(r.user_id);
    }

    const end = new Date();
    end.setHours(0, 0, 0, 0);
    const cells: { date: string; level: "green" | "yellow" | "muted"; month: string }[] = [];
    let perfectDays = 0;

    for (let i = 90; i >= 0; i--) {
      const d = new Date(end);
      d.setDate(end.getDate() - i);
      const k = d.toISOString().slice(0, 10);
      const set = map.get(k);
      const count = set ? set.size : 0;
      let level: "green" | "yellow" | "muted" = "muted";
      if (activeIds.length > 0 && count === activeIds.length) { level = "green"; perfectDays++; }
      else if (count > 0) level = "yellow";
      cells.push({ date: k, level, month: d.toLocaleString("default", { month: "short" }) });
    }
    return { cells, perfectDays };
  }, [rows, activeIds]);

  // ── Month labels for heatmap ───────────────────────────────────────
  const heatmapMonths = useMemo(() => {
    const seen = new Set<string>();
    const labels: { month: string; colIndex: number }[] = [];
    heatmap.cells.forEach((c, i) => {
      const col = Math.floor(i / 7);
      if (!seen.has(c.month)) { seen.add(c.month); labels.push({ month: c.month, colIndex: col }); }
    });
    return labels;
  }, [heatmap.cells]);

  // ── Trend sentence ─────────────────────────────────────────────────
  const trendSentence = useMemo(() => {
    const vals = weeklyTrendData.map((d) => d.Hours);
    if (vals.length < 2) return null;
    const last3 = vals.slice(-3);
    const rising = last3.every((v, i) => i === 0 || v >= last3[i - 1]);
    const falling = last3.every((v, i) => i === 0 || v <= last3[i - 1]);
    if (rising) return "📈 Up for 3 consecutive weeks";
    if (falling) return "📉 Declined for 3 consecutive weeks — let's turn it around";
    return null;
  }, [weeklyTrendData]);

  // ── Achievements (unlocked only) ───────────────────────────────────
  const studiedTodayCount = useMemo(
    () => members.filter((m) => getMemberTodayHours(m) > 0).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [members, now]
  );

  const achievements = useMemo(() => {
    const all = [
      { title: "Synergy Spark", desc: "Every teammate logged a session today.", icon: "🤝", unlocked: members.length > 0 && studiedTodayCount === members.length },
      { title: "Centurion Workspace", desc: `${teamData.totalHours.toFixed(0)}h of collective focus logged.`, icon: "⚔️", unlocked: teamData.totalHours >= 100 },
      { title: "Diligence Core", desc: "Team maintained a 5-day study streak.", icon: "⚡", unlocked: teamStreak >= 5 },
      { title: "Hive Engine", desc: `${rows.length} workspace sessions completed.`, icon: "🐝", unlocked: rows.length >= 150 },
      { title: "Century Streak", desc: "Team studied together for 10 consecutive days.", icon: "🏆", unlocked: teamStreak >= 10 },
    ];
    return all.filter((a) => a.unlocked);
  }, [members, studiedTodayCount, teamData, teamStreak, rows]);

  // ── Insights (top 4, ranked by importance) ────────────────────────
  const insights = useMemo(() => {
    const list: { emoji: string; text: string; tone: "warm" | "cool" }[] = [];
    const goalPct = Math.round((todayTotal / Math.max(1, dailyGoalHours)) * 100);
    const topContributor = contributions[0];

    // 1. Streak (highest priority)
    if (teamStreak >= 10) list.push({ emoji: "🔥", text: `Team hit a ${teamStreak}-day streak — exceptional consistency!`, tone: "warm" });
    else if (teamStreak >= 5) list.push({ emoji: "🔥", text: `${teamStreak}-day team streak — everyone is showing up.`, tone: "warm" });
    else if (teamStreak === 0) list.push({ emoji: "⚠️", text: "Streak reset. Study together today to start a new one.", tone: "cool" });

    // 2. Goal status
    if (goalPct >= 100) list.push({ emoji: "🎉", text: `Today's goal crushed at ${goalPct}%! Outstanding collective effort.`, tone: "warm" });
    else if (goalPct >= 70) list.push({ emoji: "🎯", text: `${goalPct}% of today's goal reached — almost there!`, tone: "warm" });
    else if (goalPct > 0) list.push({ emoji: "🎯", text: `Team is at ${goalPct}% of today's goal. Keep the momentum going.`, tone: "cool" });

    // 3. Top contributor
    if (topContributor && topContributor.todayH > 0) {
      list.push({ emoji: "🏆", text: `${topContributor.name} is leading today with ${formatHumanHours(topContributor.todayH)} — ${topContributor.todayPct}% of team study.`, tone: "warm" });
    }

    // 4. Momentum
    if (momentum.thisWeekVsLastWeekChange > 20) list.push({ emoji: "📈", text: `Weekly focus up ${momentum.thisWeekVsLastWeekChange}% vs last week — the team is accelerating.`, tone: "warm" });
    else if (momentum.thisWeekVsLastWeekChange > 0) list.push({ emoji: "📈", text: `Up ${momentum.thisWeekVsLastWeekChange}% vs last week.`, tone: "warm" });
    else if (momentum.thisWeekVsLastWeekChange < 0) list.push({ emoji: "📉", text: `Down ${Math.abs(momentum.thisWeekVsLastWeekChange)}% vs last week — time to rally.`, tone: "cool" });

    // 5. Top subject
    if (activities.length > 0) {
      list.push({ emoji: "📚", text: `${activities[0].name} led the week with ${formatHumanHours(activities[0].hours)} of team focus.`, tone: "warm" });
    }

    return list.slice(0, 4);
  }, [teamStreak, todayTotal, dailyGoalHours, contributions, momentum, activities]);

  // ── Hero summary paragraph ─────────────────────────────────────────
  const heroParagraph = useMemo(() => {
    const studying = members.filter((m) => m.status === "studying" || m.status === "coding" || m.status === "reading");
    const parts: string[] = [];

    if (todayTotal > 0) {
      parts.push(`Today your team logged ${formatHumanHours(todayTotal)}`);
      if (momentum.todayVsYesterdayChange > 0) parts[0] += `, up ${momentum.todayVsYesterdayChange}% vs yesterday`;
      else if (momentum.todayVsYesterdayChange < 0) parts[0] += `, down ${Math.abs(momentum.todayVsYesterdayChange)}% vs yesterday`;
      parts[0] += ".";
    } else {
      parts.push("No study sessions logged today yet.");
    }

    if (studying.length > 0) {
      parts.push(`${studying.length} ${studying.length === 1 ? "member is" : "members are"} studying right now.`);
    }

    const remaining = dailyGoalHours - todayTotal;
    if (remaining > 0.1 && todayTotal > 0) {
      parts.push(`Study ${formatHumanHours(remaining)} more to hit today's team goal.`);
    } else if (remaining <= 0 && todayTotal > 0) {
      parts.push("Today's goal is complete — great work everyone! 🎉");
    }

    return parts.join(" ");
  }, [todayTotal, members, momentum.todayVsYesterdayChange, dailyGoalHours]);

  // ── Workspace Health ───────────────────────────────────────────────
  const workspaceHealth = useMemo(() => {
    // Consistency: % of last 30 days with full team participation
    const last30Cells = heatmap.cells.slice(-30);
    const fullDays = last30Cells.filter((c) => c.level === "green").length;
    const consistencyPct = last30Cells.length > 0 ? Math.round((fullDays / last30Cells.length) * 100) : 0;

    // Goal completion: today's %
    const goalPct = Math.round((todayTotal / Math.max(1, dailyGoalHours)) * 100);

    // Participation: members who studied today
    const participationPct = members.length > 0 ? Math.round((studiedTodayCount / members.length) * 100) : 0;

    // Focus quality: focus ratio
    const focusQuality = teamData.productivityRatio;

    const status = (pct: number) => {
      if (pct >= 75) return "Excellent" as const;
      if (pct >= 40) return "Good" as const;
      return "Needs Attention" as const;
    };

    return [
      { label: "Consistency", value: `${consistencyPct}%`, desc: `Full team study on ${fullDays} of last 30 days`, status: status(consistencyPct) },
      { label: "Goal Completion", value: `${Math.min(goalPct, 100)}%`, desc: "Today's team daily goal", status: status(goalPct) },
      { label: "Participation", value: `${studiedTodayCount} / ${members.length}`, desc: "Members studied today", status: status(participationPct) },
      { label: "Focus Quality", value: `${focusQuality}%`, desc: "Focus vs total session time", status: status(focusQuality) },
    ];
  }, [heatmap, todayTotal, dailyGoalHours, members, studiedTodayCount, teamData]);

  // ── Next Recommendation ────────────────────────────────────────────
  const nextRecommendation = useMemo(() => {
    const goalPct = (todayTotal / Math.max(1, dailyGoalHours)) * 100;
    const remaining = dailyGoalHours - todayTotal;

    // Priority 1: today's goal gap
    if (goalPct < 100 && todayTotal > 0 && remaining > 0.05) {
      return { emoji: "🎯", text: `Study ${formatHumanHours(remaining)} more to complete today's team goal.` };
    }

    // Priority 2: nobody studied today
    if (todayTotal === 0) {
      return { emoji: "🚀", text: "No one has studied today yet. Start a session to kick things off!" };
    }

    // Priority 3: streak milestone proximity
    if (teamStreak > 0) {
      const next = teamStreak < 5 ? 5 : teamStreak < 10 ? 10 : teamStreak < 30 ? 30 : null;
      if (next) {
        const needed = next - teamStreak;
        return { emoji: "🔥", text: `${needed} more day${needed === 1 ? "" : "s"} of everyone studying to reach a ${next}-day team streak!` };
      }
    }

    // Priority 4: weekly goal gap
    const weekGoal = dailyGoalHours * 5;
    const weekRemaining = weekGoal - teamData.weeklyHours;
    if (weekRemaining > 0) {
      return { emoji: "📅", text: `${formatHumanHours(weekRemaining)} left to complete this week's team goal.` };
    }

    // Priority 5: unstudied subject (check for gaps in activities this week)
    if (activities.length < 3 && members.length > 1) {
      return { emoji: "📚", text: "Try studying a variety of subjects together — diverse topics build stronger foundations." };
    }

    // Default
    return { emoji: "💪", text: "Keep the momentum going — consistency is what separates great teams." };
  }, [todayTotal, dailyGoalHours, teamStreak, teamData, activities, members]);

  // ── Live status helpers ────────────────────────────────────────────
  const studying = members.filter((m) => m.status === "studying" || m.status === "coding" || m.status === "reading");
  const goalPct = Math.min(100, Math.round((todayTotal / Math.max(1, dailyGoalHours)) * 100));
  const topContrib = contributions.slice(0, 3);
  const medals = ["🥇", "🥈", "🥉"];

  return (
    <div className="p-4 lg:p-6 max-w-[1400px] mx-auto space-y-5">

      {/* ── ACT 1: HERO ───────────────────────────────────────────── */}
      <section className="hive-card p-5 space-y-4">
        <div className="flex items-baseline justify-between gap-3">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Workspace · Hive</div>
            <h1 className="text-lg font-semibold tracking-tight mt-0.5">Team Analytics</h1>
          </div>
          <div className="text-[12px] text-muted-foreground shrink-0">
            {new Date().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
          </div>
        </div>

        <div>
          <div className="text-[13px] text-muted-foreground">{greeting()} 👋</div>
          <div className="text-4xl font-bold tabular-nums mt-1 text-foreground tracking-tight">
            {formatHumanHours(todayTotal)}
          </div>
          <div className="text-[12px] text-muted-foreground mt-0.5">team focus today</div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11.5px]">
            <span className="text-muted-foreground">Daily goal</span>
            <span className="font-medium tabular-nums">{goalPct}% of {formatHumanHours(dailyGoalHours)}</span>
          </div>
          <Progress value={goalPct} className="h-2" />
        </div>

        <p className="text-[12.5px] text-muted-foreground leading-relaxed">{heroParagraph}</p>

        <div className="flex items-center gap-3 flex-wrap">
          {teamStreak > 0 && (
            <span className="inline-flex items-center gap-1 text-[11.5px] font-medium bg-amber-500/10 text-amber-500 px-2.5 py-0.5 rounded-full border border-amber-500/20">
              <Flame className="w-3.5 h-3.5 fill-amber-500" />
              {teamStreak}-day streak
            </span>
          )}
          {studying.length > 0 && (
            <span className="inline-flex items-center gap-1 text-[11.5px] font-medium bg-emerald-500/10 text-emerald-500 px-2.5 py-0.5 rounded-full border border-emerald-500/20">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              {studying.length} studying now
            </span>
          )}
        </div>
      </section>

      {/* ── ACT 2: TODAY'S HIGHLIGHTS ────────────────────────────── */}
      {insights.length > 0 && (
        <section className="space-y-2">
          <SectionLabel>Today's Highlights</SectionLabel>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {insights.map((ins, i) => (
              <div
                key={i}
                className={cn(
                  "hive-card px-4 py-3 flex items-start gap-2.5 border",
                  ins.tone === "warm"
                    ? "border-amber-500/15 bg-amber-500/[0.03]"
                    : "border-blue-500/15 bg-blue-500/[0.03]"
                )}
              >
                <span className="text-lg shrink-0 leading-none mt-0.5">{ins.emoji}</span>
                <p className="text-[12.5px] leading-snug text-foreground/85">{ins.text}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ── ACT 3: MOMENTUM ──────────────────────────────────────── */}
      <section className="space-y-2">
        <SectionLabel>Momentum</SectionLabel>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <MomentumTile
            label="Today vs Yesterday"
            current={formatHumanHours(todayTotal)}
            prev={formatHumanHours(momentum.yesterdayHours)}
            pct={momentum.todayVsYesterdayChange}
          />
          <MomentumTile
            label="This Week vs Last"
            current={formatHumanHours(teamData.weeklyHours)}
            prev={formatHumanHours(momentum.lastWeekHours)}
            pct={momentum.thisWeekVsLastWeekChange}
          />
          <MomentumTile
            label="This Month vs Last"
            current={formatHumanHours(teamData.monthlyHours)}
            prev={formatHumanHours(momentum.lastMonthHours)}
            pct={momentum.thisMonthVsLastMonthChange}
          />
        </div>
      </section>

      {/* ── ACT 4: WHO SHOWED UP ─────────────────────────────────── */}
      <section className="hive-card p-4 space-y-4">
        <div className="flex items-center justify-between">
          <SectionLabel inline>Who Showed Up</SectionLabel>
          <div className="flex items-center gap-1 text-[11px] bg-muted/30 rounded-md p-0.5">
            <button
              onClick={() => setTab("today")}
              className={cn(
                "px-2.5 py-0.5 rounded text-[11px] transition-colors",
                tab === "today" ? "bg-background shadow-sm text-foreground font-medium" : "text-muted-foreground"
              )}
            >
              Today
            </button>
            <button
              onClick={() => setTab("week")}
              className={cn(
                "px-2.5 py-0.5 rounded text-[11px] transition-colors",
                tab === "week" ? "bg-background shadow-sm text-foreground font-medium" : "text-muted-foreground"
              )}
            >
              This Week
            </button>
          </div>
        </div>

        {contributions.length === 0 ? (
          <p className="text-[12px] text-muted-foreground py-2">No members found.</p>
        ) : (
          <div className="space-y-3">
            {contributions.map((m, i) => {
              const hours = tab === "today" ? m.todayH : m.weekH;
              const pct = tab === "today" ? m.todayPct : m.weekPct;
              const noStudy = hours < 0.01;
              return (
                <div key={m.user_id} className={cn("space-y-1.5", noStudy && "opacity-40")}>
                  <div className="flex items-center justify-between text-[12px]">
                    <div className="flex items-center gap-2">
                      <span className="text-[14px] w-5 text-center">{i < 3 ? medals[i] : ""}</span>
                      <Avatar className="w-6 h-6">
                        {m.avatar_url && <AvatarImage src={m.avatar_url} alt={m.name} />}
                        <AvatarFallback className="text-[9px]" style={{ backgroundColor: (m.color || "#888") + "22", color: m.color || "#888" }}>
                          {m.initials}
                        </AvatarFallback>
                      </Avatar>
                      <span className="font-medium truncate max-w-[120px]">{m.name}</span>
                      {(m.status === "studying" || m.status === "coding" || m.status === "reading") && (
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-muted-foreground font-mono tabular-nums text-[11px]">
                        {noStudy ? "—" : formatHumanHours(hours)}
                      </span>
                      {!noStudy && (
                        <span className="text-[11px] text-muted-foreground">{pct}%</span>
                      )}
                    </div>
                  </div>
                  {!noStudy && (
                    <Progress value={pct} className="h-1" />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ── ACT 5: WHAT WE STUDIED ───────────────────────────────── */}
      {activities.length > 0 && (
        <section className="hive-card p-4 space-y-4">
          <SectionLabel inline>What We Studied</SectionLabel>
          <div className="space-y-3">
            {activities.map((a) => {
              const max = activities[0].hours || 1;
              return (
                <div key={a.name}>
                  <div className="flex items-center justify-between text-[12px] mb-1">
                    <span className="truncate font-medium">{a.name}</span>
                    <span className="text-muted-foreground font-mono tabular-nums shrink-0 ml-2">{formatHumanHours(a.hours)}</span>
                  </div>
                  <Progress value={(a.hours / max) * 100} className="h-1.5" />
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ── ACT 6: 13-WEEK HABIT ─────────────────────────────────── */}
      <section className="hive-card p-4 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-1">
          <SectionLabel inline>13-Week Habit</SectionLabel>
          <span className="text-[11.5px] text-muted-foreground">
            {heatmap.perfectDays} perfect {heatmap.perfectDays === 1 ? "day" : "days"} in 13 weeks
          </span>
        </div>

        {/* Month labels */}
        <div className="relative overflow-x-auto">
          <div className="flex gap-[3px] text-[9px] text-muted-foreground/60 mb-1 ml-0 min-w-max">
            {heatmapMonths.map((lbl) => (
              <div
                key={lbl.month + lbl.colIndex}
                style={{ marginLeft: lbl.colIndex === 0 ? 0 : undefined, gridColumn: lbl.colIndex + 1 }}
                className="w-[14px] shrink-0"
              >
                {lbl.month}
              </div>
            ))}
          </div>
          <div className="grid grid-flow-col grid-rows-7 gap-[3px] min-w-max">
            {heatmap.cells.map((c) => (
              <div
                key={c.date}
                title={c.date}
                className={cn(
                  "w-3.5 h-3.5 rounded-sm transition-colors",
                  c.level === "green" ? "bg-emerald-500" : c.level === "yellow" ? "bg-amber-400/50" : "bg-muted/40"
                )}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center gap-4 text-[10px] text-muted-foreground pt-1 border-t border-border/30">
          <div className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 shrink-0" />Full synergy</div>
          <div className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-amber-400/50 shrink-0" />Partial</div>
          <div className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-muted/40 shrink-0" />Idle</div>
        </div>
      </section>

      {/* ── ACT 7: 6-WEEK GROWTH ─────────────────────────────────── */}
      <section className="hive-card p-4 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-1">
          <SectionLabel inline>6-Week Growth</SectionLabel>
          {trendSentence && <span className="text-[11.5px] text-muted-foreground">{trendSentence}</span>}
        </div>
        <div className="h-[180px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={weeklyTrendData} margin={{ top: 4, right: 4, left: -28, bottom: 4 }}>
              <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.07} strokeDasharray="3 3" />
              <XAxis dataKey="weekLabel" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: "currentColor", opacity: 0.5 }} />
              <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: "currentColor", opacity: 0.5 }} tickFormatter={(v) => `${v}h`} />
              <Tooltip
                cursor={{ fill: "currentColor", opacity: 0.04 }}
                contentStyle={{ backgroundColor: "hsl(var(--background))", borderColor: "hsl(var(--border))", borderRadius: "8px", fontSize: "11.5px" }}
                formatter={(v: number) => [formatHumanHours(v), "Focus"]}
              />
              <Bar dataKey="Hours" fill="hsl(var(--primary))" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* ── ACT 8: MILESTONES ────────────────────────────────────── */}
      {achievements.length > 0 ? (
        <section className="space-y-2">
          <SectionLabel>Milestones</SectionLabel>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {achievements.map((a) => (
              <div key={a.title} className="hive-card p-3.5 flex items-start gap-3 border border-primary/15 bg-primary/[0.02]">
                <span className="text-2xl shrink-0 select-none">{a.icon}</span>
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[12.5px] font-semibold truncate">{a.title}</span>
                    <CheckCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-snug">{a.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <section className="hive-card p-4 flex items-start gap-3">
          <span className="text-2xl">🏅</span>
          <div>
            <div className="text-[12.5px] font-medium">First milestone incoming</div>
            <p className="text-[11.5px] text-muted-foreground mt-0.5">Study together for 5 consecutive days to unlock your first team milestone.</p>
          </div>
        </section>
      )}

      {/* ── ACT 9: WORKSPACE HEALTH ──────────────────────────────── */}
      <section className="hive-card p-4 space-y-3">
        <SectionLabel inline>Workspace Health</SectionLabel>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {workspaceHealth.map((dim) => (
            <div key={dim.label} className="flex items-center justify-between gap-3 py-2 border-b border-border/30 last:border-0 sm:last:border-b sm:[&:nth-child(2)]:border-b sm:[&:nth-child(3)]:border-0 sm:[&:nth-child(4)]:border-0">
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium">{dim.label}</div>
                <div className="text-[11px] text-muted-foreground truncate">{dim.desc}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[13px] font-semibold tabular-nums">{dim.value}</span>
                <HealthPill status={dim.status} />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── ACT 10: NEXT RECOMMENDATION ─────────────────────────── */}
      <section className="hive-card p-4 flex items-start gap-3 border border-primary/20 bg-primary/[0.02]">
        <Lightbulb className="w-5 h-5 text-primary shrink-0 mt-0.5" />
        <div>
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground mb-1">Next Recommendation</div>
          <p className="text-[13.5px] font-medium leading-snug">
            {nextRecommendation.emoji} {nextRecommendation.text}
          </p>
        </div>
      </section>

    </div>
  );
}

// ── Sub-components ───────────────────────────────────────────────────

function SectionLabel({ children, inline = false }: { children: React.ReactNode; inline?: boolean }) {
  const cls = "text-[11px] uppercase tracking-wider text-muted-foreground font-medium";
  return inline ? <div className={cls}>{children}</div> : <div className={cls}>{children}</div>;
}

function MomentumTile({ label, current, prev, pct }: { label: string; current: string; prev: string; pct: number }) {
  const isUp = pct > 0;
  const isFlat = pct === 0;

  const verdict = () => {
    if (isFlat) return "No change";
    if (Math.abs(pct) >= 25) return isUp ? "🚀 Big jump" : "⚠ Sharp drop";
    if (Math.abs(pct) >= 10) return isUp ? "Improving" : "Falling behind";
    return isUp ? "Slightly up" : "Slightly down";
  };

  return (
    <div className="hive-card p-3.5 space-y-2">
      <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xl font-bold tabular-nums text-foreground">{current}</span>
        {!isFlat ? (
          <span className={cn("flex items-center gap-0.5 text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0",
            isUp ? "bg-emerald-500/10 text-emerald-500" : "bg-red-500/10 text-red-500"
          )}>
            {isUp ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
            {isUp ? "+" : ""}{pct}%
          </span>
        ) : (
          <span className="text-[11px] text-muted-foreground px-2 py-0.5 bg-muted/30 rounded-full shrink-0">—</span>
        )}
      </div>
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-muted-foreground">prev {prev}</span>
        <span className={cn("font-medium", isUp ? "text-emerald-500" : isFlat ? "text-muted-foreground" : "text-red-400")}>
          {verdict()}
        </span>
      </div>
    </div>
  );
}

function HealthPill({ status }: { status: "Excellent" | "Good" | "Needs Attention" }) {
  return (
    <span className={cn(
      "text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0",
      status === "Excellent" ? "bg-emerald-500/10 text-emerald-500" :
      status === "Good" ? "bg-amber-500/10 text-amber-500" :
      "bg-red-500/10 text-red-400"
    )}>
      {status}
    </span>
  );
}
