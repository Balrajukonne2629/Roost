import { Link, useRouterState } from "@tanstack/react-router";
import {
  BarChart3,
  Bell,
  Calendar,
  CheckSquare,
  Clock,
  Home,
  ListChecks,
  MessageSquare,
  Moon,
  Settings,
  Sparkles,
  Sun,
  User,
  Users,
} from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { RoostLogo } from "@/components/roost-logo";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useTeamSelection } from "@/hooks/use-team";
import { useTimer } from "@/hooks/use-timer";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { to: "/", label: "Dashboard", title: "Dashboard", icon: Home },
  { to: "/timer", label: "Timer", title: "Focus Timer", icon: Clock },
  { to: "/sessions", label: "Sessions", title: "Sessions", icon: ListChecks },
  { to: "/analytics", label: "Analytics", title: "Analytics", icon: BarChart3 },
  { to: "/hive", label: "Hive", title: "Hive Intelligence", icon: Sparkles },
  { to: "/tasks", label: "Tasks", title: "Tasks", icon: CheckSquare },
  { to: "/calendar", label: "Calendar", title: "Calendar", icon: Calendar },
  { to: "/chat", label: "Chat", title: "Team Chat & Vault", icon: MessageSquare },
  { to: "/notifications", label: "Inbox", title: "Notifications", icon: Bell },
  { to: "/team", label: "Team", title: "Team", icon: Users },
  { to: "/profile", label: "Profile", title: "Profile", icon: User },
  { to: "/settings", label: "Settings", title: "Settings", icon: Settings },
] as const;

const EXTRA_TITLES: Record<string, string> = {
  "/auth": "Sign In",
  "/onboarding": "Team Onboarding",
  "/history": "Study History",
};

const MOBILE_NAV = NAV_ITEMS.slice(0, 5);

function BackgroundTimer({ userId, teamId }: { userId?: string; teamId?: string }) {
  useTimer(userId, teamId);
  return null;
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { user, loading } = useAuth();
  const selection = useTeamSelection(user?.id);
  const teamId = selection.team?.id;
  const needsTeam = ["/analytics", "/team", "/tasks", "/chat", "/calendar", "/onboarding"].includes(pathname);
  // Close team-specific forms on a switch so a draft cannot be sent to the wrong team.
  const resetForms = ["/team", "/tasks", "/chat", "/calendar", "/sessions"].includes(pathname);
  const { theme, toggle } = useTheme();
  const current = NAV_ITEMS.find((item) => item.to === pathname);
  const pageTitle = current?.title ?? EXTRA_TITLES[pathname] ?? "Roost";

  useEffect(() => {
    document.title = pageTitle === "Roost" ? "Roost" : `${pageTitle} — Roost`;
  }, [pageTitle]);

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground md:flex-row">
      {pathname !== "/timer" && <BackgroundTimer userId={user?.id} teamId={teamId} />}
      <aside className="hidden w-56 shrink-0 flex-col border-r border-sidebar-border bg-sidebar p-3 text-sidebar-foreground md:flex">
        <div className="flex items-center gap-2 px-3 py-2 text-lg font-semibold tracking-tight">
          <RoostLogo className="size-6 shrink-0" />
          <span>Roost</span>
        </div>
        <nav aria-label="Primary" className="mt-2 flex flex-1 flex-col gap-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => {
            const active = pathname === to;
            return (
              <Link
                key={to}
                to={to}
                className={cn(
                  "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  active
                    ? "bg-sidebar-accent text-sidebar-accent-foreground"
                    : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"
                )}
              >
                <Icon className="size-4 shrink-0" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="pt-safe sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b border-border bg-background/95 px-4 backdrop-blur">
          <div className="flex min-w-0 items-center gap-2">
            <RoostLogo className="size-5 shrink-0 md:hidden" />
            <span className="truncate text-base font-semibold">{pageTitle}</span>
          </div>
          {pathname !== "/timer" && pathname !== "/auth" && selection.teams.length > 1 && (
            <select
              aria-label="Active team"
              className="ml-auto mr-2 max-w-[42%] rounded-md border bg-background px-2 py-1 text-sm"
              value={teamId}
              onChange={e => selection.selectTeam(e.target.value)}
            >
              {selection.teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
            </select>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={toggle}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          >
            {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </Button>
        </header>

        <main key={resetForms ? teamId : undefined} className="flex-1 overflow-x-hidden px-4 py-4 pb-20 md:p-6">
          {needsTeam && (loading || selection.isLoading) ? (
            <p role="status">Loading teams…</p>
          ) : needsTeam && selection.error ? (
            <div role="alert" className="space-y-2">
              <p>Could not load teams. {selection.error.message}</p>
              <Button onClick={() => void selection.refetch()}>Retry</Button>
            </div>
          ) : children}
        </main>
      </div>

      <nav
        aria-label="Mobile navigation"
        className="pb-safe fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-border bg-background/95 backdrop-blur md:hidden"
      >
        {MOBILE_NAV.map(({ to, label, icon: Icon }) => {
          const active = pathname === to;
          return (
            <Link
              key={to}
              to={to}
              className={cn(
                "touch-target flex flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-medium",
                active ? "text-primary" : "text-muted-foreground"
              )}
            >
              <Icon className="size-5" />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
