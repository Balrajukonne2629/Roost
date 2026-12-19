import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { LiveStatusList } from "@/components/live-status";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/use-auth";
import { useLiveStatus } from "@/hooks/use-live-status";
import { useProfile } from "@/hooks/use-profile";
import { useSessions } from "@/hooks/use-sessions";
import { useTeam } from "@/hooks/use-team";
import { useTeamProfiles } from "@/hooks/use-team-profiles";
import { computeWellbeingStats } from "@/lib/wellbeing";

export const Route = createFileRoute("/")({
  component: DashboardPage,
});

function DashboardPage() {
  const { user, loading: authLoading } = useAuth();
  const { team } = useTeam(user?.id, user?.email);
  const { getMember } = useTeamProfiles(team?.id, user?.id);
  const { profile } = useProfile(user?.id);
  const { sessions, isLoading: sessLoading, error: sessError } = useSessions(user?.id, team?.id);
  const { rows: liveRows, nowMs: liveNowMs, isLoading: liveLoading, error: liveError } =
    useLiveStatus(team?.id);

  const timeZone = profile?.timezone || "UTC";
  const stats = useMemo(
    () => computeWellbeingStats(sessions, new Date(), timeZone),
    [sessions, timeZone]
  );

  if (authLoading) {
    return (
      <div className="mx-auto max-w-3xl space-y-3">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-border bg-card p-6">
        <h1 className="text-xl font-semibold">Welcome to Roost</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Sign in to track focus sessions, collaborate with your study team, and sync progress.
        </p>
        <Button asChild className="mt-4">
          <Link to="/auth">Sign in / Sign up</Link>
        </Button>
      </div>
    );
  }

  const dailyGoalHours = profile?.daily_study_goal_hours ?? 2;
  const weeklyTargetHours = dailyGoalHours * 7;
  const weekHours = Number((stats.thisWeek.focusSeconds / 3600).toFixed(1));
  const weekPct = Math.min(100, Math.round((weekHours / weeklyTargetHours) * 100));

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-4">
          <h2 className="text-sm font-medium text-muted-foreground">Today</h2>
          {sessLoading ? (
            <Skeleton className="mt-2 h-8 w-24" />
          ) : sessError ? (
            <p className="mt-2 text-sm text-destructive">{sessError.message}</p>
          ) : (
            <p className="mt-1 text-2xl font-semibold">
              {Math.round(stats.today.focusSeconds / 60)}m focus
            </p>
          )}
        </section>

        <section className="rounded-xl border border-border bg-card p-4">
          <h2 className="text-sm font-medium text-muted-foreground">
            Weekly Goal ({weekHours}/{weeklyTargetHours}h)
          </h2>
          <Progress value={weekPct} className="mt-3" />
        </section>
      </div>

      <section className="rounded-xl border border-border bg-card p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Team now</h2>
          <Button asChild size="sm" variant="outline">
            <Link to="/timer">Open Timer</Link>
          </Button>
        </div>
        <LiveStatusList
          rows={liveRows}
          getMember={getMember}
          currentUserId={user.id}
          nowMs={liveNowMs}
          isLoading={liveLoading}
          error={liveError}
          activeOnly
        />
      </section>
    </div>
  );
}
