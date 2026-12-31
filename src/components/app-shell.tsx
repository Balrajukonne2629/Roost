import { formatDuration } from "@/components/timer-duration";
import { computeTimerSnapshot } from "@/lib/timer-machine";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  Folder,
  BarChart3,
  Bell,
  Calendar,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  Menu,
  Search,
  Home,
  History,
  ListChecks,
  LogOut,
  Maximize2,
  MessageSquare,
  Moon,
  Settings,
  Sparkles,
  Sun,
  Users,
  X,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Drawer } from "vaul";
import { toast } from "sonner";
import { usePageSwipe } from "@/hooks/use-page-swipe";
import { TeamSearch } from "@/components/team-search";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { MemberAvatar } from "@/components/member-badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RoostLogo } from "@/components/roost-logo";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useTeamSelection } from "@/hooks/use-team";
import { useProfile } from "@/hooks/use-profile";
import { useTeamProfiles } from "@/hooks/use-team-profiles";
import { resolveMemberDisplay } from "@/lib/avatar";
import { useTimer } from "@/hooks/use-timer";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const [home, timer, tasks, calendar] = [
  { to: "/", label: "Home", icon: Home },
  { to: "/timer", label: "Timer", icon: Clock },
  { to: "/tasks", label: "Tasks", icon: CheckSquare },
  { to: "/calendar", label: "Calendar", icon: Calendar },
] as const;

const primary = [home, timer, tasks, calendar] as const;
const mobilePrimary = [timer, tasks, home, calendar] as const;

const messages = [
  { to: "/chat", label: "Chat", icon: MessageSquare },
  { to: "/notifications", label: "Inbox", icon: Bell },
] as const;

const groups = [
  {
    title: "Study",
    items: [
      { to: "/sessions", label: "Sessions & Goals", icon: ListChecks },
      { to: "/analytics", label: "Analytics", icon: BarChart3 },
      { to: "/history", label: "Study History", icon: History },
      { to: "/hive", label: "Hive", icon: Sparkles },
    ],
  },
  {
    title: "Collaboration",
    items: [
      { to: "/team", label: "Team", icon: Users },
      { to: "/vault", label: "Vault", icon: Folder },
    ],
  },
] as const;

const secondary = groups.map((group) => group.items).flat();
const destinations = [...primary, ...messages, ...secondary];

const searchPages = [...destinations, { to: "/profile", label: "Profile" }, { to: "/settings", label: "Settings" }] as const;

const titles: Record<string, string> = {
  "/auth": "Sign In",
  "/onboarding": "Team Onboarding",
  "/profile": "Profile",
  "/settings": "Settings",
  "/timer": "Focus Timer",
  "/chat": "Team Chat",
  "/notifications": "Notifications",
  "/hive": "Hive Intelligence",
};

function NavDrawer({
  side,
  title,
  trigger,
  children,
  active,
}: {
  side: "left" | "right";
  title: string;
  trigger: ReactNode;
  children: (close: () => void) => ReactNode;
  active: boolean;
}) {
  const [open, setOpen] = useState(false);
  const more = side === "right";
  return (
    <Drawer.Root direction={side} open={open} onOpenChange={setOpen} autoFocus>
      <Drawer.Trigger
        aria-label={title}
        className={cn(
          more ? "nav-tab" : "size-12 grid place-items-center rounded-full",
          (active || open) && "nav-selected"
        )}
      >
        {trigger}
      </Drawer.Trigger>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/35 lg:bg-black/10" />
        <Drawer.Content
          aria-describedby={undefined}
          className={cn(
            "pt-safe pb-safe fixed inset-y-0 z-50 flex w-[85vw] max-w-80 flex-col bg-card shadow-xl outline-none motion-reduce:transition-none",
            more ? "right-0 lg:top-[calc(4rem+env(safe-area-inset-top))]" : "left-0"
          )}
        >
          <div className="flex items-center justify-between border-b px-4 py-1">
            <Drawer.Title className="text-xl font-bold">{title}</Drawer.Title>
            <Drawer.Close
              aria-label="Close"
              className="size-12 grid place-items-center rounded-lg hover:bg-muted"
            >
              <X size={20} />
            </Drawer.Close>
          </div>
          <div className="touch-scrolling overflow-y-auto px-4 py-3">
            {children(() => setOpen(false))}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function BackgroundTimer({
  userId,
  teamId,
  teams,
}: {
  userId?: string;
  teamId?: string;
  teams: readonly { id: string; name: string }[];
}) {
  const timer = useTimer(userId, teamId);
  const { state } = timer;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (state.status === "idle") return;
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [state.status]);
  if (!userId || state.status === "idle") return null;
  const origin = teams.find((team) => team.id === timer.runningTeamId);
  const { focusSeconds } = computeTimerSnapshot(state, now);
  const status = state.status === "break" ? "On break" : "Focusing";
  return (
    <aside className="mini-timer fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 bg-background px-3 py-2 lg:sticky lg:top-[calc(4rem+env(safe-area-inset-top))] lg:inset-x-auto lg:bottom-auto lg:px-6 lg:pb-0">
      <Link
        to="/timer"
        className="mx-auto flex min-h-14 max-w-[66rem] items-center gap-3 rounded-xl border border-primary/25 bg-card px-4 py-2 shadow-sm hover:border-primary"
      >
        <span className="size-2 shrink-0 rounded-full bg-primary" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{state.subject}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {status}
            {origin && " · " + origin.name}
            {timer.local ? " · Phone only" : timer.offline && " · Offline"}
          </span>
        </span>
        <span className="text-lg font-semibold tabular-nums">{formatDuration(focusSeconds)}</span>
        <span className="hidden text-sm font-semibold text-primary lg:inline">Open timer</span>
        <Maximize2 size={18} aria-hidden="true" />
      </Link>
    </aside>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { user, loading, signOut } = useAuth();
  const selection = useTeamSelection(user?.id);
  const teamId = selection.team?.id;
  const mainRef = usePageSwipe(mobilePrimary, pathname, teamId);
  const showSearch = user && mobilePrimary.some(page => page.to === pathname);
  const needsTeam = ["/analytics", "/team", "/tasks", "/chat", "/vault", "/calendar", "/onboarding"].includes(
    pathname
  );
  // Close team-specific forms on a switch so a draft cannot be sent to the wrong team.
  const resetForms = ["/team", "/tasks", "/chat", "/vault", "/calendar", "/sessions"].includes(pathname);
  const { theme, toggle } = useTheme();
  const { profile } = useProfile(user?.id);
  const { getMember } = useTeamProfiles(teamId, user?.id);
  const member = user && getMember(user.id);
  const account =
    member && !member.isFormer
      ? member
      : resolveMemberDisplay(profile ?? { full_name: "", email: user?.email ?? "Guest" });
  const pageTitle =
    titles[pathname] ?? destinations.find((item) => item.to === pathname)?.label ?? "Roost";
  const me = pathname === "/profile" || pathname === "/settings";

  useEffect(() => {
    document.title = pageTitle === "Roost" ? "Roost" : `${pageTitle} — Roost`;
  }, [pageTitle]);

  const profileMenu = (close: () => void) => (
    <div>
      <div className="flex items-center gap-3 pb-2">
        <MemberAvatar member={account} size="md" />
        <div className="min-w-0">
          <p className="truncate font-display text-lg font-bold">{account.displayName}</p>
          <p className="truncate text-sm text-muted-foreground">{selection.team?.name}</p>
        </div>
      </div>
      <Button asChild variant="outline" className="mb-1 h-12 w-full border-primary text-primary">
        <Link to={user ? "/profile" : "/auth"} onClick={close}>
          {user ? "View profile" : "Sign in"}
        </Link>
      </Button>
      <Link className="nav-row" to="/settings" onClick={close}>
        <Settings />
        Settings
      </Link>
      <button className="nav-row" onClick={toggle} aria-pressed={theme === "dark"}>
        {theme === "dark" ? <Moon /> : <Sun />}Dark mode
        <span className="ml-auto text-sm text-muted-foreground">
          {theme === "dark" ? "On" : "Off"}
        </span>
      </button>
      {user && (
        <button
          className="nav-row mt-1 rounded-none border-t"
          onClick={() => {
            close();
            void signOut()
              .then(() => toast.success("Signed out"))
              .catch((e) => toast.error(e.message));
          }}
        >
          <LogOut />
          Sign out
        </button>
      )}
    </div>
  );

  const tabs = (
    items: readonly ((typeof primary)[number] | (typeof messages)[number])[],
    compact = false
  ) =>
    items.map(({ to, label, icon: Icon }) => (
      <Link
        key={to}
        to={to}
        aria-label={label}
        className={cn("nav-tab", pathname === to && "nav-selected")}
      >
        <Icon size={22} />
        {!compact && label}
      </Link>
    ));
  const more = (
    <NavDrawer
      title="More"
      side="right"
      active={secondary.some((item) => item.to === pathname)}
      trigger={
        <>
          <Menu size={22} />
          More
        </>
      }
    >
      {(close) =>
        groups.map((group) => (
          <section key={group.title} className="first:mb-2 first:border-b first:pb-2">
            <h3 className="mb-1 px-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {group.title}
            </h3>
            {group.items.map(({ to, label, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                onClick={close}
                className={cn("nav-row", pathname === to && "bg-primary/10 text-primary")}
              >
                <Icon />
                {label}
                <ChevronRight className="ml-auto" />
              </Link>
            ))}
          </section>
        ))
      }
    </NavDrawer>
  );
  return (
    <div className="app-shell flex overflow-x-clip min-h-dvh flex-col bg-background text-foreground">
      <header className="pt-safe sticky top-0 z-30 border-b bg-card">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-3 lg:gap-4 lg:px-6">
          <Link
            to="/"
            className="hidden items-center gap-2 font-display text-2xl font-bold lg:flex"
          >
            <RoostLogo className="size-10 text-primary" />
            Roost
          </Link>
          <div className="lg:hidden">
            <NavDrawer
              title="Account"
              side="left"
              active={me}
              trigger={<MemberAvatar member={account} />}
            >
              {profileMenu}
            </NavDrawer>
          </div>
          {pathname !== "/timer" && pathname !== "/auth" && selection.teams.length > 1 ? (
            <label className="flex min-w-0 max-w-20 sm:max-w-40 items-center gap-1 rounded-xl border bg-background px-2">
              <Users className="hidden size-4 shrink-0 text-primary sm:block" />
              <select
                aria-label="Active team"
                className="h-11 min-w-0 truncate bg-transparent text-sm font-medium"
                value={teamId}
                onChange={(e) => selection.selectTeam(e.target.value)}
              >
                {selection.teams.map((team) => (
                  <option className="bg-card" key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <span className={cn("max-w-44 truncate font-semibold", teamId && "hidden xl:block")}>
              {pathname === "/timer" ? pageTitle : (selection.team?.name ?? pageTitle)}
            </span>
          )}
          {showSearch && (
            <button
              aria-label="Search"
              onClick={() => setSearchOpen(true)}
              className="flex h-11 min-w-11 max-w-72 flex-1 items-center gap-2 rounded-xl border bg-background px-3 text-sm text-muted-foreground hover:border-primary"
            >
              <Search className="size-4 shrink-0" />
              <span className="truncate">Search</span>
            </button>
          )}
          <nav aria-label="Primary" className="ml-auto hidden h-full items-center lg:flex">
            {tabs(primary)}
            {tabs(messages)}
            {more}
            <Popover open={profileOpen} onOpenChange={setProfileOpen}>
              <PopoverTrigger
                className={cn("nav-tab", (profileOpen || me) && "nav-selected")}
                aria-label="Me"
              >
                <MemberAvatar member={account} />
                <span className="flex items-center">
                  Me
                  <ChevronDown size={14} />
                </span>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                className="max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-2xl"
              >
                {profileMenu(() => setProfileOpen(false))}
              </PopoverContent>
            </Popover>
          </nav>
          <nav aria-label="Messages" className="ml-auto flex shrink-0 lg:hidden">
            {tabs(messages, true)}
          </nav>
        </div>
      </header>
      {showSearch && (
        <ResponsiveSheet
          key={user.id + teamId}
          open={searchOpen}
          onOpenChange={setSearchOpen}
          title="Search"
          description={selection.team?.name}
          footer={
            <Button variant="outline" className="w-full" onClick={() => setSearchOpen(false)}>
              Close
            </Button>
          }
        >
          <TeamSearch pages={searchPages} teamId={teamId} userId={user.id} onSelect={() => setSearchOpen(false)} />
        </ResponsiveSheet>
      )}
      {pathname !== "/timer" && (
        <BackgroundTimer userId={user?.id} teamId={teamId} teams={selection.teams} />
      )}
      <main
        ref={mainRef}
        key={resetForms ? teamId : undefined}
        className="flex-1 overflow-x-hidden px-4 py-4 pb-[calc(5rem+env(safe-area-inset-bottom))] lg:p-6"
      >
        {needsTeam && (loading || selection.isLoading) ? (
          <p role="status">Loading teams…</p>
        ) : needsTeam && selection.error ? (
          <div role="alert" className="space-y-2">
            <p>Could not load teams. {selection.error.message}</p>
            <Button onClick={() => void selection.refetch()}>Retry</Button>
          </div>
        ) : (
          children
        )}
      </main>
      <nav
        aria-label="Mobile navigation"
        className="pb-safe fixed inset-x-0 bottom-0 z-30 flex justify-around border-t bg-card lg:hidden"
      >
        {tabs(mobilePrimary)}
        {more}
      </nav>
    </div>
  );
}
