import { Circle, ChevronRight, Play } from "lucide-react";
import { useTasks } from "@/hooks/use-tasks";
import { formatDateKeyInTimezone, goalWeek } from "@/lib/date-key";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { LiveStatusList } from "@/components/live-status";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/use-auth";
import { useLiveStatus } from "@/hooks/use-live-status";
import { useProfile } from "@/hooks/use-profile";
import { useSessionMetrics } from "@/hooks/use-sessions";
import { useTeamSelection } from "@/hooks/use-team";
import { useTeamProfiles } from "@/hooks/use-team-profiles";
import { computeWellbeingStats } from "@/lib/wellbeing";

export const Route = createFileRoute("/")({
  component: DashboardPage,
});

function DashboardPage() {
  const { user, loading: authLoading } = useAuth();
  const selection = useTeamSelection(user?.id);
  const { team } = selection;
  const { getMember } = useTeamProfiles(team?.id, user?.id);
  const { profile } = useProfile(user?.id);
  const { sessions, isLoading: sessLoading, error: sessError } = useSessionMetrics(user?.id);
  const {
    rows: liveRows,
    nowMs: liveNowMs,
    isLoading: liveLoading,
    error: liveError,
  } = useLiveStatus(team?.id);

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
        <h1 className="page-heading">Welcome to Roost</h1>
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

  const firstName = profile?.full_name?.trim().split(/\s+/)[0];
  return (
    <div className="mx-auto max-w-[66rem] space-y-3 sm:space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="page-heading min-w-0 truncate">
          {firstName ? "Hello, " + firstName : "Welcome to Roost"}
        </h1>
        <Button asChild className="home-timer rounded-xl">
          <Link to="/timer">
            <Play />
            Focus timer
          </Link>
        </Button>
      </div>
      {selection.error ? (
        <section role="alert" className="space-y-2 rounded-xl border p-4">
          <p>Could not load teams. {selection.error.message}</p>
          <Button onClick={() => void selection.refetch()}>Retry</Button>
        </section>
      ) : (
        selection.isSuccess &&
        !team && (
          <section className="space-y-3 rounded-xl border bg-card p-3 sm:p-4">
            <h2 className="font-semibold">Set up your study team</h2>
            <p className="text-sm text-muted-foreground">
              Create a team or join one to start the timer and share progress.
            </p>
            <Button asChild>
              <Link to="/onboarding">Create or join a team</Link>
            </Button>
          </section>
        )
      )}
      <div className="grid gap-3 sm:gap-3.5 sm:grid-cols-2">
        <section className="rounded-2xl border border-primary/20 bg-primary/10 p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <h2 className="text-base sm:text-lg font-semibold">Today’s focus</h2>
            <Link to="/history" className="text-[0.8125rem] sm:text-sm font-semibold text-primary hover:underline">
              Study history
            </Link>
          </div>
          {sessLoading ? (
            <Skeleton className="mt-2 h-10 w-28" />
          ) : sessError ? (
            <p role="alert" className="mt-2 text-sm text-destructive">
              {sessError.message}
            </p>
          ) : (
            <>
              <p className="font-display text-2xl sm:text-[2rem] font-bold tabular-nums">
                {duration(stats.today.focusSeconds)}
              </p>
              <p className="text-sm text-muted-foreground">
                {stats.today.sessionCount} {stats.today.sessionCount === 1 ? "session" : "sessions"}
              </p>
            </>
          )}
        </section>
        <section className="rounded-2xl border bg-card p-3 sm:p-4">
          <h2 className="text-base sm:text-lg font-semibold">Weekly goal</h2>
          {sessLoading ? (
            <Skeleton className="mt-2 h-10 w-28" />
          ) : sessError ? (
            <p className="text-muted-foreground">Progress unavailable</p>
          ) : (
            <>
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-display text-2xl sm:text-[2rem] font-bold tabular-nums">
                  {duration(stats.thisWeek.focusSeconds)}
                </span>
                <span className="text-muted-foreground">/ {weeklyTargetHours}h</span>
                <span className="ml-auto font-semibold text-primary">{weekPct}%</span>
              </div>
              <Progress aria-label="Weekly goal" value={weekPct} className="mt-2 h-2.5" />
            </>
          )}
        </section>
        {team && (
          <>
            <OpenTasks teamId={team.id} userId={user.id} />
            <section className="min-w-0 rounded-2xl border bg-card p-3 sm:p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base sm:text-lg font-semibold">Team now</h2>
                <Link to="/team" className="text-[0.8125rem] sm:text-sm font-semibold text-primary hover:underline">
                  View team
                </Link>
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
          </>
        )}
      </div>
      {!sessError && (
        <section className="rounded-2xl border bg-card p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base sm:text-lg font-semibold">Weekly activity</h2>
            {team && (
              <Link to="/analytics" className="text-[0.8125rem] sm:text-sm font-semibold text-primary hover:underline">
                View analytics
              </Link>
            )}
          </div>
          {sessLoading ? (
            <Skeleton className="mt-3 h-36" />
          ) : (
            <ActivityChart totals={stats.dailyTotals} timeZone={timeZone} />
          )}
        </section>
      )}
    </div>
  );
}

function duration(seconds: number) {
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? minutes + "m" : Math.floor(minutes / 60) + "h " + (minutes % 60) + "m";
}

function OpenTasks({ teamId, userId }: { teamId: string; userId: string }) {
  const { tasks, isLoading } = useTasks(teamId, userId);
  const open = tasks.filter((task) => !task.parent_id && task.status !== "done").slice(0, 3);
  return (
    <section className="min-w-0 rounded-2xl border bg-card p-3 sm:p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base sm:text-lg font-semibold">Open tasks</h2>
        <Link to="/tasks" className="text-[0.8125rem] sm:text-sm font-semibold text-primary hover:underline">
          View all tasks
        </Link>
      </div>
      {isLoading ? (
        <Skeleton className="mt-2 h-16" />
      ) : open.length ? (
        <ul className="mt-1 divide-y">
          {open.map((task) => (
            <li key={task.id}>
              <Link to="/tasks" className="flex min-h-11 items-center gap-3 hover:text-primary">
                <Circle className="size-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{task.title}</span>
                <ChevronRight className="ml-auto size-4 shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">No open tasks to show.</p>
      )}
    </section>
  );
}

function ActivityChart({
  totals,
  timeZone,
}: {
  totals: { date: string; focusSeconds: number }[];
  timeZone: string;
}) {
  const now = new Date();
  const today = formatDateKeyInTimezone(now, timeZone);
  const monday = goalWeek(now, timeZone).start;
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label, index) => {
    const date = new Date(monday);
    date.setUTCDate(date.getUTCDate() + index);
    const key = date.toISOString().slice(0, 10);
    return { key, label, seconds: totals.find((day) => day.date === key)?.focusSeconds ?? 0 };
  });
  const max = Math.max(3600, ...days.map((day) => day.seconds));
  return (
    <ol className="mt-3 grid grid-cols-7 gap-1 text-center text-xs sm:text-sm">
      {days.map(({ key, label, seconds }) => (
        <li key={key} className="flex min-w-0 flex-col items-center gap-1">
          <span className="flex h-24 w-full items-end justify-center border-b border-border bg-[linear-gradient(var(--border)_1px,transparent_1px)] bg-size-[100%_33.33%]">
            <span
              className={
                key === today
                  ? "w-2/3 max-w-16 rounded-t-md bg-primary"
                  : "w-2/3 max-w-16 rounded-t-md bg-primary/55"
              }
              style={{ height: (seconds / max) * 100 + "%" }}
            />
          </span>
          <span className="font-medium">{label}</span>
          <span className="text-muted-foreground text-balance">
            {key > today ? "–" : duration(seconds)}
          </span>
        </li>
      ))}
    </ol>
  );
}
