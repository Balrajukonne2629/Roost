import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MemberBadge } from "@/components/member-badge";
import { useAuth } from "@/hooks/use-auth";
import { useProfile } from "@/hooks/use-profile";
import { useSessionMetrics } from "@/hooks/use-sessions";
import { useTeam } from "@/hooks/use-team";
import { useTeamAnalytics } from "@/hooks/use-team-analytics";
import { useTeamProfiles } from "@/hooks/use-team-profiles";
import { computeWellbeingStats } from "@/lib/wellbeing";

export const Route = createFileRoute("/analytics")({
  component: AnalyticsPage,
});

const fmtHours = (sec: number) => `${(sec / 3600).toFixed(1)}h`;

function AnalyticsPage() {
  const { user, loading } = useAuth();
  const { team, isLoading: teamLoading } = useTeam(user?.id, user?.email);
  const { getMember } = useTeamProfiles(team?.id, user?.id);
  const { profile } = useProfile(user?.id);
  const { sessions, error: sessionError, isLoading: sessionLoading } = useSessionMetrics(user?.id);
  const timeZone = profile?.timezone || "UTC";
  const { summary, feed, isLoading, error } = useTeamAnalytics(team?.id, timeZone);

  const wellbeing = useMemo(
    () => computeWellbeingStats(sessions, new Date(), timeZone),
    [sessions, timeZone]
  );

  if (sessionError) return <p role="alert">{sessionError.message}</p>;
  if (loading || teamLoading || sessionLoading) return <p role="status">Loading analytics…</p>;
  if (!user || !team) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-border bg-card p-5">
        <p className="text-sm text-muted-foreground">
          {user ? "Join a team to view analytics." : "Sign in to view analytics."}
        </p>
        <Button asChild className="mt-3">
          <Link to={!user ? "/auth" : "/onboarding"}>{!user ? "Sign in" : "Onboarding"}</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="page-heading">Analytics</h1>
      <Tabs defaultValue="wellbeing">
        <TabsList>
          <TabsTrigger value="wellbeing">Personal Wellbeing</TabsTrigger>
          <TabsTrigger value="team">Team Analytics</TabsTrigger>
        </TabsList>

        <TabsContent value="wellbeing" className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            {[
              ["Today", wellbeing.today],
              ["This week", wellbeing.thisWeek],
              ["Last 7 days", wellbeing.last7Days],
              ["This month", wellbeing.thisMonth],
            ].map(([label, stat]) => {
              const s = stat as typeof wellbeing.today;
              return (
                <div key={String(label)} className="rounded-xl border border-border bg-card p-4">
                  <div className="text-xs text-muted-foreground">{String(label)}</div>
                  <div className="mt-1 text-xl font-semibold">{fmtHours(s.focusSeconds)}</div>
                  <div className="text-xs text-muted-foreground">
                    {s.sessionCount} sessions · {s.focusRatio}% focus
                  </div>
                </div>
              );
            })}
          </div>

          <section className="rounded-xl border border-border bg-card p-4">
            <h2 className="text-sm font-semibold">Daily trend ({timeZone})</h2>
            <div className="mt-3 space-y-1.5 text-sm">
              {wellbeing.dailyTotals.slice(-14).map((d) => (
                <div key={d.date} className="flex items-center justify-between">
                  <span className="text-muted-foreground">{d.date}</span>
                  <span className="font-medium">{fmtHours(d.focusSeconds)}</span>
                </div>
              ))}
              {wellbeing.dailyTotals.length === 0 && (
                <p className="text-muted-foreground">No sessions yet.</p>
              )}
            </div>
          </section>
        </TabsContent>

        <TabsContent value="team" className="space-y-4">
          {error ? <p role="alert">Could not load analytics for {team.name}. {error.message}</p>
            : isLoading ? <p role="status">Loading {team.name} analytics…</p> : <>
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="text-xs text-muted-foreground">Team today</div>
              <div className="mt-1 text-xl font-semibold">
                {fmtHours(summary?.today_seconds ?? 0)}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="text-xs text-muted-foreground">Team week</div>
              <div className="mt-1 text-xl font-semibold">
                {fmtHours(summary?.week_seconds ?? 0)}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="text-xs text-muted-foreground">Team month</div>
              <div className="mt-1 text-xl font-semibold">
                {fmtHours(summary?.month_seconds ?? 0)}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="text-xs text-muted-foreground">Team streak</div>
              <div className="mt-1 text-xl font-semibold">{summary?.team_streak ?? 0}d</div>
            </div>
          </div>

          <section className="rounded-xl border border-border bg-card p-4">
            <h2 className="text-sm font-semibold">Team Activity Feed · {team.name}</h2>
            <div className="mt-3 space-y-2 text-sm">
              {feed.map((item) => (
                <div key={`${item.kind}-${item.id}`} className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <MemberBadge member={getMember(item.actor_id)} />
                    <span className="truncate">{item.summary}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {new Date(item.occurred_at).toLocaleDateString()}
                  </span>
                </div>
              ))}
              {feed.length === 0 && <p className="text-muted-foreground">No team activity yet.</p>}
            </div>
          </section>
          </>}
        </TabsContent>
      </Tabs>
    </div>
  );
}
