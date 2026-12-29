import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { useProfile } from "@/hooks/use-profile";
import { useSessionMetrics } from "@/hooks/use-sessions";
import { useTeam } from "@/hooks/use-team";
import { useTeamAnalytics } from "@/hooks/use-team-analytics";
import { answerHiveQuery } from "@/lib/hive-intelligence";
import { computeWellbeingStats } from "@/lib/wellbeing";

export const Route = createFileRoute("/hive")({
  component: HivePage,
});

function HivePage() {
  const { user } = useAuth();
  const { team } = useTeam(user?.id, user?.email);
  const { profile } = useProfile(user?.id);
  const { sessions, isLoading, error } = useSessionMetrics(user?.id);
  const timeZone = profile?.timezone || "UTC";
  const { summary } = useTeamAnalytics(team?.id, timeZone);

  const [query, setQuery] = useState("");
  const [messages, setMessages] = useState<Array<{ role: "user" | "hive"; text: string }>>([]);

  const ctx = useMemo(() => {
    const wb = computeWellbeingStats(sessions, new Date(), timeZone);
    const top = summary?.members?.[0] ?? null;
    return {
      personalTodayMin: Math.round(wb.today.focusSeconds / 60),
      personalWeekMin: Math.round(wb.thisWeek.focusSeconds / 60),
      teamTodayMin: Math.round((summary?.today_seconds ?? 0) / 60),
      teamWeekMin: Math.round((summary?.week_seconds ?? 0) / 60),
      teamStreak: summary?.team_streak ?? 0,
      topMemberName: top?.full_name ?? null,
      topMemberMin: Math.round((top?.week_sec ?? 0) / 60),
      upcomingEventsCount: 0,
      openTasksCount: 0,
    };
  }, [sessions, summary, timeZone]);

  if (error) return <p role="alert">{error.message}</p>;
  if (isLoading) return <p role="status">Loading study history…</p>;

  function handleAsk(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    const answer = answerHiveQuery(query, ctx);
    setMessages((prev) => [...prev, { role: "user", text: query.trim() }, { role: "hive", text: answer }]);
    setQuery("");
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="rounded-xl border border-border bg-card p-5">
        <h1 className="page-heading">Hive Intelligence</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Rule-based study assistant. Runs locally on your data with zero external calls.
        </p>
      </div>

      <div className="space-y-2 rounded-xl border border-border bg-card p-4">
        {messages.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Try: &ldquo;How much did I study today?&rdquo;, &ldquo;Team total this week?&rdquo;, or
            &ldquo;Team streak?&rdquo;
          </p>
        )}
        {messages.map((m, idx) => (
          <div
            key={idx}
            className={
              m.role === "user"
                ? "ml-auto max-w-[85%] rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground"
                : "mr-auto max-w-[85%] rounded-lg bg-muted px-3 py-2 text-sm"
            }
          >
            {m.text}
          </div>
        ))}
      </div>

      <form onSubmit={handleAsk} className="flex gap-2">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Ask Hive Intelligence…"
        />
        <Button type="submit">Ask</Button>
      </form>
    </div>
  );
}
