import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { routeAndExecuteHiveQuery, type HiveRouterContext, type HiveRouteExecutionResult } from "@/lib/hive-intent-router";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Sparkles, Send, User, Zap } from "lucide-react";
import { formatHumanHours, type StudySession, type StudyGoalInput, type TodoItemInput, type CalendarEventInput } from "@/lib/analytics-engine";

export const Route = createFileRoute("/assistant")({
  head: () => ({
    meta: [
      { title: "Hive Intelligence · Roost" },
      { name: "description", content: "Deterministic study analytics, goal pacing, and intelligent recommendations." },
      { property: "og:title", content: "Hive Intelligence · Roost" },
      { property: "og:description", content: "Deterministic study analytics, goal pacing, and intelligent recommendations." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AssistantPage,
});

interface Msg {
  role: "user" | "assistant";
  content: string;
  intent?: string;
  telemetryType?: string;
  candidates?: string[];
}

/** Renders formatted text with inline bold (<strong>) and italic segments without markdown library dependencies */
export function renderFormattedContent(text: string): React.ReactNode {
  const lines = text.split("\n");
  return (
    <div className="space-y-1">
      {lines.map((line, lIdx) => {
        if (!line.trim()) {
          return <div key={lIdx} className="h-1.5" />;
        }

        const parts: React.ReactNode[] = [];
        const regex = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
        let lastIndex = 0;
        let match: RegExpExecArray | null;

        while ((match = regex.exec(line)) !== null) {
          const matchIndex = match.index;
          if (matchIndex > lastIndex) {
            parts.push(line.slice(lastIndex, matchIndex));
          }
          const raw = match[0];
          if (raw.startsWith("**") && raw.endsWith("**")) {
            parts.push(
              <strong key={`${lIdx}-${matchIndex}`} className="font-semibold text-foreground">
                {raw.slice(2, -2)}
              </strong>
            );
          } else if (raw.startsWith("*") && raw.endsWith("*")) {
            parts.push(
              <span key={`${lIdx}-${matchIndex}`} className="italic text-muted-foreground text-[12px]">
                {raw.slice(1, -1)}
              </span>
            );
          }
          lastIndex = regex.lastIndex;
        }

        if (lastIndex < line.length) {
          parts.push(line.slice(lastIndex));
        }

        return (
          <div key={lIdx} className="leading-relaxed">
            {parts}
          </div>
        );
      })}
    </div>
  );
}

/** Formats any deterministic Hive result into clean human-readable markdown */
function formatHiveResponse(res: HiveRouteExecutionResult): string {
  if (!res.handled || !res.result) {
    if (res.candidates && res.candidates.length > 0) {
      return `🤔 **Did you mean:**\n\nI couldn't match that exact query, but here are some related questions based on your data:`;
    }
    return (
      `I can help you analyze your study data, goal pacing, and focus habits with zero estimation errors. Here is what you can ask me:\n\n` +
      `• **Study Hours**: *"How many hours did I study this week?"* or *"Hours spent on DSA"*\n` +
      `• **Productivity Streaks**: *"What is my current study streak?"*\n` +
      `• **Focus Efficiency**: *"What is my focus efficiency ratio?"*\n` +
      `• **Today's Breakdown**: *"What did I study today?"*\n` +
      `• **Weekly Patterns**: *"What is my most productive day of the week?"*\n` +
      `• **Subject Trends**: *"Which subjects are declining or neglected?"* or *"Least focused subject"*\n` +
      `• **Goal Pacing**: *"What is my goal pacing / will I finish on time?"*\n` +
      `• **Actionable Advice**: *"What should I focus on next / what do you recommend?"*\n` +
      `• **Recap Summaries**: *"Give me a weekly recap summary"*\n` +
      `• **Tasks & Calendar**: *"What pending tasks or upcoming events do I have?"*`
    );
  }

  const { intent, result } = res;
  const val = result.value;

  switch (intent) {
    case "activity_hours": {
      const fs = val.filteredSubject;
      if (fs) {
        return (
          `📊 **${fs.name} Study Hours**\n\n` +
          `• **Focus Time**: **${formatHumanHours(fs.hours)}** across **${fs.sessionCount} session${fs.sessionCount !== 1 ? "s" : ""}**\n` +
          `• **Share of Period Focus**: **${fs.percentage}%** (Total across subjects: ${formatHumanHours(val.totalHours)})\n\n` +
          `*Basis: ${result.basis.description}*`
        );
      }
      if (val.totalSessions === 0) {
        return `📊 **Study Hours Summary**\n\nNo study sessions logged for this timeframe.\n\n*Basis: ${result.basis.description}*`;
      }
      const lines = val.activityBreakdown.map(
        (a: any) => `• **${a.name}**: ${formatHumanHours(a.hours)} (${a.percentage}%) · ${a.sessionCount} session${a.sessionCount !== 1 ? "s" : ""}`
      );
      return (
        `📊 **Study Hours Summary**\n\n` +
        `Total Focus Time: **${formatHumanHours(val.totalHours)}** across **${val.totalSessions} session${val.totalSessions !== 1 ? "s" : ""}**.\n\n` +
        `**Breakdown by Subject**:\n${lines.join("\n")}\n\n` +
        `*Basis: ${result.basis.description}*`
      );
    }

    case "subject_extremes": {
      if (result.status === "insufficient_data" || !val.mostFocused) {
        return `🎯 **Subject Focus Extremes**\n\nNeed at least 2 distinct studied subjects to identify extremes.\n\n*Basis: ${result.basis.description}*`;
      }
      return (
        `🎯 **Subject Focus Extremes**\n\n` +
        `• **Most Focused**: **${val.mostFocused.name}** (${formatHumanHours(val.mostFocused.hours)} · ${val.mostFocused.sessionCount} sessions)\n` +
        `• **Least Focused**: **${val.leastFocused?.name}** (${formatHumanHours(val.leastFocused?.hours || 0)} · ${val.leastFocused?.sessionCount || 0} sessions)\n` +
        `• **Focus Spread**: **${formatHumanHours(val.spreadHours)}** difference across ${val.distinctSubjectsCount} subjects.\n\n` +
        `*Basis: ${result.basis.description}*`
      );
    }

    case "consistency": {
      const sign = val.durationDeltaHours > 0 ? "+" : "";
      return (
        `📈 **Week-over-Week Consistency**\n\n` +
        `• **This Week**: ${formatHumanHours(val.currentWeekHours)} (${val.currentWeekSessions} sessions)\n` +
        `• **Last Week**: ${formatHumanHours(val.previousWeekHours)} (${val.previousWeekSessions} sessions)\n` +
        `• **Delta**: **${sign}${formatHumanHours(val.durationDeltaHours)} (${sign}${val.durationDeltaPercent}%)**\n` +
        `• **Velocity Trend**: **${val.velocityTrend.toUpperCase()}**\n\n` +
        `*Basis: ${result.basis.description}*`
      );
    }

    case "goal_progress": {
      if (val.goals.length === 0) {
        return `🎯 **Goal Progress**\n\nNo active study goals found. You can configure study goals in your Dashboard.\n\n*Basis: ${result.basis.description}*`;
      }
      const gLines = val.goals.map(
        (g: any) => `• **${g.name}**: ${g.actualHours}h / ${g.targetHours}h (**${g.progressPercent}%**) — ${g.isCompleted ? "✅ Completed" : `${(g.targetHours - g.actualHours).toFixed(1)}h remaining`}`
      );
      return (
        `🎯 **Goal Progress**\n\n` +
        `Tracking **${val.totalActiveGoals} active goal${val.totalActiveGoals !== 1 ? "s" : ""}**:\n\n` +
        `${gLines.join("\n")}\n\n` +
        `*Basis: ${result.basis.description}*`
      );
    }

    case "pending_tasks": {
      const taskList = val.tasks || [];
      if (val.totalPending === 0 || taskList.length === 0) {
        return `📋 **Pending Tasks**\n\nAll tasks completed! You have no pending tasks.\n\n*Basis: ${result.basis.description}*`;
      }
      const tLines = taskList.slice(0, 5).map(
        (t: any) => `• ${t.priority === "high" ? "🔴" : t.priority === "medium" ? "🟡" : "🟢"} **[${t.priority.toUpperCase()}]** ${t.title}${t.dueDate ? ` *(Due: ${new Date(t.dueDate).toLocaleDateString()})*` : ""}${t.isOverdue ? " *(Overdue)*" : ""}`
      );
      return (
        `📋 **Pending Tasks**\n\n` +
        `You have **${val.totalPending} pending task${val.totalPending !== 1 ? "s" : ""}** (${val.overdueCount} overdue, ${val.highPriorityCount} high-priority).\n\n` +
        `**Top Priorities**:\n${tLines.join("\n")}\n\n` +
        `*Basis: ${result.basis.description}*`
      );
    }

    case "recap": {
      const topSub = val.topActivities?.[0]?.name || "None";
      const topHours = val.topActivities?.[0]?.hours || 0;
      const peak = val.peakFocusDay ? `${val.peakFocusDay.date} (${formatHumanHours(val.peakFocusDay.focusHours)})` : "None";
      return (
        `📅 **Study Recap (${val.timeframe?.toUpperCase() || "WEEK"})**\n\n` +
        `• **Focus Time**: **${formatHumanHours(val.totalFocusHours)}** across **${val.totalSessions} sessions**\n` +
        `• **Top Subject**: **${topSub}** (${formatHumanHours(topHours)})\n` +
        `• **Peak Study Day**: **${peak}**\n` +
        `• **Tasks Finished**: **${val.tasksCompletedCount}**\n` +
        `• **Events Attended**: **${val.eventsAttendedCount}**\n\n` +
        `*Basis: ${result.basis.description}*`
      );
    }

    case "streak": {
      const days = val.streakDays ?? 0;
      const statusMsg =
        days > 0
          ? "🔥 Active streak maintained! Log a session tomorrow to keep the momentum going."
          : "⏳ Log a session today to start a new study streak.";
      return (
        `🔥 **Study Streak**\n\n` +
        `Current Streak: **${days} consecutive day${days !== 1 ? "s" : ""}**\n` +
        `Status: ${statusMsg}\n\n` +
        `*Basis: ${result.basis.description}*`
      );
    }

    case "focus_ratio": {
      const focusSec = val.totalFocusSeconds ?? 0;
      const breakSec = val.totalBreakSeconds ?? 0;
      const ratio = val.focusRatio ?? 0;
      return (
        `⚡ **Focus & Efficiency Ratio**\n\n` +
        `• **Focus Time**: ${formatHumanHours(focusSec / 3600)}\n` +
        `• **Break Time**: ${formatHumanHours(breakSec / 3600)}\n` +
        `• **Efficiency Score**: **${ratio}% active focus** (${val.totalSessions ?? 0} total sessions)\n\n` +
        `*Basis: ${result.basis.description}*`
      );
    }

    case "calendar_events": {
      const eventList = val.events || [];
      if (eventList.length === 0) {
        return `🗓️ **Upcoming Schedule & Deadlines**\n\nNo upcoming events or exams found for this window.\n\n*Basis: ${result.basis.description}*`;
      }
      const eLines = eventList.map(
        (e: any) => `• **${e.title}** — ${e.startTime ? new Date(e.startTime).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "Scheduled"}`
      );
      return (
        `🗓️ **Upcoming Schedule & Deadlines**\n\n` +
        `Found **${val.totalCount ?? eventList.length} upcoming event${(val.totalCount ?? eventList.length) !== 1 ? "s" : ""}**:\n\n` +
        `${eLines.join("\n")}\n\n` +
        `*Basis: ${result.basis.description}*`
      );
    }

    case "today_session_list": {
      if (val.totalCount === 0) {
        return `⏱️ **Today's Study Sessions**\n\nNo study sessions logged yet today. Start a timer to begin your first session!\n\n*Basis: ${result.basis.description}*`;
      }
      const sLines = val.sessions.map(
        (s: any) => `• **${s.subject}**: ${formatHumanHours(s.focusSeconds / 3600)} *(Started ${new Date(s.startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })})*`
      );
      return (
        `⏱️ **Today's Study Sessions**\n\n` +
        `Total Today: **${formatHumanHours(val.totalFocusHours)}** (${val.totalCount} session${val.totalCount !== 1 ? "s" : ""})\n\n` +
        `${sLines.join("\n")}\n\n` +
        `*Basis: ${result.basis.description}*`
      );
    }

    case "day_pattern": {
      if (result.status === "insufficient_data") {
        return `🗓️ **Day of Week Productivity Pattern**\n\nRequires at least 7 days of study history to determine your productivity patterns.\n\n*Basis: ${result.basis.description}*`;
      }
      const pLines = Object.entries(val.byDay)
        .filter(([_, d]: [string, any]) => d.sessionCount > 0)
        .map(([day, d]: [string, any]) => `• **${day}**: ${formatHumanHours(d.totalHours)} (${d.sessionCount} sessions)`);
      return (
        `🗓️ **Day of Week Productivity Pattern**\n\n` +
        `• **Most Productive**: **${val.mostProductiveDay}** (${formatHumanHours(val.byDay[val.mostProductiveDay]?.totalHours || 0)})\n` +
        `• **Least Productive**: **${val.leastProductiveDay}** (${formatHumanHours(val.byDay[val.leastProductiveDay]?.totalHours || 0)})\n\n` +
        `**Active Days Breakdown**:\n${pLines.join("\n")}\n\n` +
        `*Basis: ${result.basis.description}*`
      );
    }

    case "activity_decline": {
      if (val.declining.length === 0) {
        return `📉 **Subject Momentum**\n\n✅ Great job! No subjects have experienced significant focus drops (>50%) over the past 14 days.\n\n*Basis: ${result.basis.description}*`;
      }
      const dLines = val.declining.map(
        (d: any) => `• **${d.activityName}**: **${d.percentDrop}% drop** (${formatHumanHours(d.currentWeekHours)} this week vs ${formatHumanHours(d.previousWeekHours)} prior) · Last session: ${d.daysSinceLastSession}d ago`
      );
      return (
        `📉 **Declining Subjects (Last 7d vs Prior 7d)**\n\n` +
        `Found **${val.declining.length} subject${val.declining.length !== 1 ? "s" : ""}** with significant momentum drops:\n\n` +
        `${dLines.join("\n")}\n\n` +
        `*Basis: ${result.basis.description}*`
      );
    }

    case "goal_pacing": {
      if (val.goals.length === 0) {
        return `⏱️ **Goal Pacing & Burn Rate**\n\nNo active goals to calculate pacing projections for.\n\n*Basis: ${result.basis.description}*`;
      }
      const paceLines = val.goals.map(
        (g: any) => `• **${g.goalName}**: ${g.onTrack ? "🟢 **ON TRACK**" : "🔴 **BEHIND PACE**"} (${g.actualHours}h / ${g.targetHours}h · ${g.percentComplete}%)\n  *Current Pace*: ${g.currentPaceHoursPerDay}h/day vs *Required*: ${g.requiredPaceHoursPerDay}h/day (${g.daysRemaining}d left)`
      );
      return (
        `⏱️ **Goal Pacing Projections**\n\n` +
        `Summary: **${val.onTrackCount} on track**, **${val.behindPaceCount} behind pace**:\n\n` +
        `${paceLines.join("\n\n")}\n\n` +
        `*Basis: ${result.basis.description}*`
      );
    }

    case "recommendations": {
      if (val.recommendations.length === 0) {
        return `💡 **Hive Study Recommendations**\n\n✅ All systems nominal! Your goal pacing is on track, no tasks are stale, and your subject focus is balanced.\n\n*Basis: ${result.basis.description}*`;
      }
      const rLines = val.recommendations.map((r: any, idx: number) => {
        const icon = r.priority === "high" ? "🔴" : r.priority === "medium" ? "🟡" : "🟢";
        return `${idx + 1}. ${icon} **[${r.priority.toUpperCase()}] ${r.title}**\n   *Reason*: ${r.reason}\n   *Action*: ${r.actionText}`;
      });
      return (
        `💡 **Hive Tailored Recommendations**\n\n` +
        `${rLines.join("\n\n")}\n\n` +
        `*Basis: ${result.basis.description}*`
      );
    }

    default:
      return `Result: ${JSON.stringify(val, null, 2)}\n\n*Basis: ${result.basis.description}*`;
  }
}

// Module-level context cache so navigating back to /assistant is instant (0ms)
let cachedHiveContext: { userId: string; ctx: HiveRouterContext; fetchedAt: number } | null = null;

/** Loads the user's Hive context once on mount (sessions, todos, goals, events) and caches it. */
function useHiveContext(userId: string | undefined): HiveRouterContext | null {
  const [ctx, setCtx] = useState<HiveRouterContext | null>(
    cachedHiveContext && cachedHiveContext.userId === userId ? cachedHiveContext.ctx : null
  );

  useEffect(() => {
    if (!userId) {
      setCtx(null);
      return;
    }

    const now = Date.now();
    // Reuse in-memory cache if fetched within the last 60 seconds
    if (cachedHiveContext && cachedHiveContext.userId === userId && now - cachedHiveContext.fetchedAt < 60000) {
      setCtx(cachedHiveContext.ctx);
      return;
    }

    let cancelled = false;
    (async () => {
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();

      const [sessRes, todoRes, goalRes, evtRes] = await Promise.all([
        supabase
          .from("study_sessions")
          .select("id, user_id, subject, started_at, ended_at, focus_seconds, break_seconds, activity_id, study_activities(name)")
          .eq("user_id", userId)
          .gte("started_at", thirtyDaysAgo),
        supabase.from("todos").select("id, creator_id, title, priority, status, due_date, activity_id, completed_at, created_at").eq("creator_id", userId),
        supabase.from("study_goals").select("id, user_id, goal_type, name, target_hours, activity_name, activity_id, starts_at, ends_at, status").eq("user_id", userId).eq("status", "active"),
        supabase.from("calendar_events").select("id, title, starts_at, ends_at").gte("starts_at", thirtyDaysAgo),
      ]);

      const sessions: StudySession[] = (sessRes.data ?? []).map((r: any) => ({
        id: r.id, user_id: r.user_id, subject: r.subject ?? "",
        started_at: r.started_at, ended_at: r.ended_at,
        focus_seconds: r.focus_seconds ?? 0, break_seconds: r.break_seconds ?? 0,
        activity_id: r.activity_id ?? null,
        study_activities: r.study_activities ?? null,
      }));

      const todos: TodoItemInput[] = (todoRes.data ?? []).map((r: any) => ({
        id: r.id, creator_id: r.creator_id, title: r.title,
        priority: r.priority, status: r.status,
        due_date: r.due_date ?? null, activity_id: r.activity_id ?? null,
        completed_at: r.completed_at ?? null, created_at: r.created_at ?? null,
      }));

      const goals: StudyGoalInput[] = (goalRes.data ?? []).map((r: any) => ({
        id: r.id, user_id: r.user_id,
        goal_type: r.goal_type as StudyGoalInput["goal_type"],
        name: r.name, target_hours: r.target_hours,
        activity_name: r.activity_name ?? null, activity_id: r.activity_id ?? null,
        starts_at: r.starts_at, ends_at: r.ends_at ?? null,
        status: r.status as StudyGoalInput["status"],
      }));

      const calendarEvents: CalendarEventInput[] = (evtRes.data ?? []).map((r: any) => ({
        id: r.id, title: r.title,
        start_time: r.starts_at, end_time: r.ends_at ?? r.starts_at,
      }));

      if (!cancelled) {
        const newCtx: HiveRouterContext = { userId, sessions, todos, goals, calendarEvents };
        cachedHiveContext = { userId, ctx: newCtx, fetchedAt: Date.now() };
        setCtx(newCtx);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  return ctx;
}

function AssistantPage() {
  const { user } = useAuth();
  const hiveCtx = useHiveContext(user?.id);

  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const send = (overrideQuery?: string) => {
    const text = (overrideQuery || input).trim();
    if (!text) return;

    const currentContext: HiveRouterContext = hiveCtx || {
      userId: user?.id || "anonymous-user",
      sessions: [],
      todos: [],
      goals: [],
      calendarEvents: [],
    };

    // Execute pure deterministic Hive query directly on client
    const execution = routeAndExecuteHiveQuery(text, currentContext);
    const responseText = formatHiveResponse(execution);

    const next: Msg[] = [
      ...messages,
      { role: "user", content: text },
      {
        role: "assistant",
        content: responseText,
        intent: execution.intent,
        telemetryType: execution.result?.type,
        candidates: execution.candidates,
      },
    ];

    setMessages(next);
    setInput("");
  };

  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  // Generate dynamic, context-aware chips based on actual user activity
  const dynamicChips = useMemo(() => {
    const defaultSuggestions = [
      "How many hours did I study this week?",
      "What is my current study streak?",
      "What did I study today?",
      "What should I study next?",
      "What are my goal pacing projections?",
      "Which subjects are declining?",
    ];
    if (!hiveCtx || !hiveCtx.sessions || hiveCtx.sessions.length === 0) {
      return defaultSuggestions;
    }
    const sessionActs = Array.from(
      new Set(hiveCtx.sessions.map((s) => s.study_activities?.name || s.subject).filter((n) => n && n !== "—"))
    );
    if (!sessionActs.length) return defaultSuggestions;

    const topAct1 = sessionActs[0] || "DSA";
    const topAct2 = sessionActs[1] || sessionActs[0];
    const topAct3 = sessionActs[2] || sessionActs[0];

    return [
      `${topAct1} hours this week`,
      "Today's sessions",
      "Current streak",
      `${topAct2} hours this month`,
      `Total ${topAct3} time`,
      "What should I study next?",
    ];
  }, [hiveCtx]);

  return (
    <div className="flex flex-col h-[calc(100vh-3rem)]">
      <div className="px-4 lg:px-6 py-3 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground flex items-center gap-1">
            <Zap className="w-3 h-3 text-amber-500" /> Deterministic Analytics
          </div>
          <h1 className="text-lg font-semibold tracking-tight mt-0.5 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-primary" /> Hive Intelligence
          </h1>
        </div>
        <div className="text-[11.5px] sm:text-[12px] text-muted-foreground bg-muted/40 px-2.5 py-1 rounded-md border border-border/50 self-start sm:self-auto shrink-0">
          Zero LLM Token Cost · 100% Fact Grounded
        </div>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 lg:px-6 py-4">
        <div className="max-w-[820px] mx-auto space-y-4">
          {messages.length === 0 && (
            <div className="space-y-3">
              <div className="text-[13px] text-muted-foreground">
                Ask any factual question about your study hours, goals, task backlogs, streaks, or get synthesized recommendations.
              </div>
              <div className="grid sm:grid-cols-2 gap-2">
                {dynamicChips.map((s) => (
                  <button
                    key={s}
                    onClick={() => send(s)}
                    className="hive-card p-3 text-left text-[12.5px] hover:bg-muted/60 transition-colors flex items-center justify-between group cursor-pointer"
                  >
                    <span>{s}</span>
                    <Sparkles className="w-3.5 h-3.5 text-primary/40 group-hover:text-primary transition-colors shrink-0 ml-2" />
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} className="flex gap-2.5">
              <div className="w-6 h-6 rounded-md border grid place-items-center shrink-0 mt-0.5">
                {m.role === "user" ? <User className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5 text-primary" />}
              </div>
              <div className={`hive-card p-3.5 text-[13px] flex-1 min-w-0 space-y-1.5 ${m.role === "user" ? "whitespace-pre-wrap" : ""}`}>
                {m.role === "assistant" && m.intent && m.intent !== "unsupported_request" && (
                  <div className="text-[10.5px] uppercase tracking-wider font-semibold text-primary/70 mb-1">
                    Hive Intent: {m.intent} · {m.telemetryType || "fact"}
                  </div>
                )}
                {m.role === "assistant" ? renderFormattedContent(m.content) : <div className="leading-relaxed">{m.content}</div>}
                {m.role === "assistant" && m.candidates && m.candidates.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-2">
                    {m.candidates.map((c) => (
                      <button
                        key={c}
                        onClick={() => send(c)}
                        className="text-[12px] px-2.5 py-1 rounded-md border border-primary/40 bg-primary/10 hover:bg-primary/20 text-primary font-medium transition-colors flex items-center gap-1 cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3 text-primary/70 shrink-0" />
                        <span>{c}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="border-t p-3 lg:p-4 space-y-2">
        {/* Dynamic Horizontal Suggestion Chips Bar */}
        <div className="max-w-[820px] mx-auto flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          {dynamicChips.map((chip) => (
            <button
              key={chip}
              onClick={() => send(chip)}
              className="text-[11.5px] whitespace-nowrap px-3 py-1 rounded-full border border-border/80 bg-background/80 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors shrink-0 flex items-center gap-1 cursor-pointer"
            >
              <Sparkles className="w-3 h-3 text-primary/70 shrink-0" />
              <span>{chip}</span>
            </button>
          ))}
        </div>

        <div className="max-w-[820px] mx-auto flex gap-2 items-end">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKey}
            placeholder="Ask Hive Intelligence… (e.g. 'DSA hours this week', 'CN hours this month', 'What is my streak?')"
            className="min-h-[44px] max-h-40 text-[13px] resize-none"
          />
          <Button onClick={() => send()} disabled={!input.trim()} size="sm" className="h-9 gap-1.5 cursor-pointer">
            <Send className="w-3.5 h-3.5" />
            Ask
          </Button>
        </div>
      </div>
    </div>
  );
}

