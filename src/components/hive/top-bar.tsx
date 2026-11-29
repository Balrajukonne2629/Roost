import { Bell, Command, LogOut, Menu, Moon, Search, Settings, Sun, User } from "lucide-react";
import { useEffect, useState, useRef } from "react";
import { useTheme } from "@/lib/theme";
import { Button } from "@/components/ui/button";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { colorForId, initialsFromName, useAuth } from "@/lib/auth";
import { ProfileDialog } from "./profile-dialog";
import { UniversalSearchDialog } from "./universal-search-dialog";
import { useNotifications } from "@/lib/services/notification.service";
import { formatDuration, useLiveSessions } from "@/lib/live-sessions";
import { getMemberSessionMs } from "@/lib/analytics-engine";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

function DesktopLiveSessionPill() {
  const { me } = useLiveSessions();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  if (!me) return null;
  const isSessionActive =
    me.status === "studying" ||
    me.status === "coding" ||
    me.status === "reading" ||
    me.status === "break" ||
    me.status === "paused";

  if (!isSessionActive || !me.session_start) return null;

  const sessionMs = getMemberSessionMs(me, now, user?.id || "");
  const isBreak = me.status === "break" || me.status === "paused";

  return (
    <button
      onClick={() => navigate({ to: "/timer" })}
      className={cn(
        "hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium transition-all hover:bg-accent/80 cursor-pointer shrink-0 shadow-xs",
        isBreak
          ? "border-status-break/30 bg-status-break/10 text-status-break"
          : "border-status-studying/30 bg-status-studying/10 text-status-studying"
      )}
      title="View Active Study Session"
    >
      <span
        className={cn(
          "w-1.5 h-1.5 rounded-full shrink-0",
          isBreak ? "bg-status-break" : "bg-status-studying animate-pulse"
        )}
      />
      <span className="font-mono text-[11px] tabular-nums font-semibold shrink-0">
        {formatDuration(sessionMs)}
      </span>
    </button>
  );
}

export function TopBar({ onOpenMobileNav }: { onOpenMobileNav?: () => void } = {}) {
  const { theme, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const navigate = useNavigate();
  const routerState = useRouterState();
  const pathname = routerState.location.pathname;
  const isNotificationsActive = pathname === "/notifications" || pathname.startsWith("/notifications");
  const { user, profile, signOut } = useAuth();
  const { unreadCount } = useNotifications();
  const [isBellRinging, setIsBellRinging] = useState(false);
  const [isBellClickLift, setIsBellClickLift] = useState(false);
  const prevUnreadRef = useRef<number | null>(null);
  const ringTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerBellRing = () => {
    if (ringTimerRef.current) clearTimeout(ringTimerRef.current);
    setIsBellRinging(true);
    ringTimerRef.current = setTimeout(() => {
      setIsBellRinging(false);
      ringTimerRef.current = null;
    }, 400);
  };

  const handleNotificationClick = () => {
    if (!isNotificationsActive && !isBellRinging) {
      if (liftTimerRef.current) clearTimeout(liftTimerRef.current);
      setIsBellClickLift(true);
      liftTimerRef.current = setTimeout(() => {
        setIsBellClickLift(false);
        liftTimerRef.current = null;
      }, 240);
    }
    navigate({ to: "/notifications" });
  };

  useEffect(() => {
    if (prevUnreadRef.current !== null && unreadCount > prevUnreadRef.current) {
      triggerBellRing();
    }
    prevUnreadRef.current = unreadCount;
  }, [unreadCount]);

  useEffect(() => {
    return () => {
      if (ringTimerRef.current) clearTimeout(ringTimerRef.current);
      if (liftTimerRef.current) clearTimeout(liftTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);

  const displayName = profile?.full_name || user?.email || "You";
  const initials = initialsFromName(displayName);
  const color = user ? colorForId(user.id) : "oklch(0.7 0.14 250)";

  const handleSignOut = async () => {
    await signOut();
    toast.success("Signed out");
  };

  return (
    <>
      {/* ─── DESKTOP HEADER (md and above) ─── */}
      <header className="hidden md:flex sticky top-0 z-30 bg-background/85 backdrop-blur-md border-b items-center justify-between px-5 h-13 transition-all duration-200">
        <div className="flex items-center gap-4 flex-1 max-w-md">
          <button
            onClick={() => setOpen(true)}
            className="flex items-center gap-2.5 h-9 w-full px-3 rounded-lg border bg-muted/40 hover:bg-muted transition-colors text-left"
          >
            <Search className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <span className="text-[12.5px] text-muted-foreground flex-1 truncate">Search files, tasks, notes…</span>
            <kbd className="flex text-[10px] text-muted-foreground items-center gap-0.5 border rounded px-1.5 py-0.5 bg-background">
              <Command className="w-2.5 h-2.5" />K
            </kbd>
          </button>
        </div>

        <div className="flex items-center gap-2.5">
          <DesktopLiveSessionPill />

          <Button
            variant="ghost"
            size="icon"
            onClick={handleNotificationClick}
            className="h-9 w-9 rounded-lg border bg-background/50 hover:bg-muted relative"
            title="Notifications"
          >
            <Bell
              fill={isNotificationsActive ? "currentColor" : "none"}
              className={cn(
                "w-4 h-4 icon-bell-settled",
                isBellRinging
                  ? "icon-bell-ringing"
                  : isNotificationsActive
                  ? "icon-bell-active-route"
                  : isBellClickLift
                  ? "icon-bell-lift"
                  : ""
              )}
            />
            {unreadCount > 0 && (
              <span className="w-2 h-2 bg-emerald-500 rounded-full absolute top-1.5 right-1.5 border border-background" />
            )}
          </Button>

          <Button variant="ghost" size="icon" className="h-9 w-9 rounded-lg border bg-background/50 hover:bg-muted" onClick={toggle} title="Toggle theme">
            {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="rounded-full p-0.5 hover:opacity-90 transition-opacity">
                <Avatar className="w-8.5 h-8.5 border">
                  {profile?.avatar_url && <AvatarImage src={profile.avatar_url} alt={displayName} />}
                  <AvatarFallback className="text-xs" style={{ backgroundColor: color + "22", color }}>{initials}</AvatarFallback>
                </Avatar>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="font-normal">
                <div className="text-[13px] font-medium truncate">{displayName}</div>
                <div className="text-[11px] text-muted-foreground truncate">{user?.email}</div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setProfileOpen(true)}><User className="w-3.5 h-3.5 mr-2" /> Edit profile</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => navigate({ to: "/settings" })}><Settings className="w-3.5 h-3.5 mr-2" /> Settings</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={handleSignOut} className="text-destructive"><LogOut className="w-3.5 h-3.5 mr-2" /> Sign out</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {/* ─── MOBILE HEADER (under md) ─── */}
      <header className="flex md:hidden flex-col sticky top-0 z-30 bg-background pt-safe px-3 pb-2 w-full transition-colors duration-200">
        <div className="bg-card border border-border/80 rounded-[20px] p-4 flex flex-col gap-3 w-full shadow-sm transition-colors">
          {/* Row 1: Hamburg, Logo, Profile */}
          <div className="flex items-center justify-between w-full">
            <div className="flex items-center gap-4">
              {/* Rounded Menu Button */}
              <button
                onClick={onOpenMobileNav}
                className="w-11 h-11 rounded-[14px] bg-muted/50 border border-border flex items-center justify-center text-foreground shrink-0 hover:bg-muted transition-colors focus:outline-none"
              >
                <Menu className="w-[22px] h-[22px]" />
              </button>

              {/* Logo & Text */}
              <div className="flex items-center gap-[10px]">
                {/* Supplied Nest Logo */}
                <svg viewBox="0 0 32 32" className="h-[30px] w-[30px] shrink-0 text-foreground" fill="none" xmlns="http://www.w3.org/2000/svg">
                  {/* Nest bottom arcs */}
                  <path d="M 4 18 C 8 26, 24 26, 28 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  <path d="M 6 21 C 10 28, 22 28, 26 21" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  <path d="M 2 15 C 6 24, 26 24, 30 15" stroke="currentColor" strokeWidth="1" strokeLinecap="round" />
                  
                  {/* Central avatar */}
                  <circle cx="16" cy="11" r="3.5" fill="currentColor" />
                  <path d="M 10 19 C 10 16, 22 16, 22 19" fill="currentColor" />
                  
                  {/* Left avatar */}
                  <circle cx="11" cy="13" r="2.5" fill="currentColor" />
                  <path d="M 7 19 C 7 17, 15 17, 15 19" fill="currentColor" />
                  
                  {/* Right avatar */}
                  <circle cx="21" cy="13" r="2.5" fill="currentColor" />
                  <path d="M 17 19 C 17 17, 25 17, 25 19" fill="currentColor" />
                </svg>
                <span className="font-semibold text-[20px] text-foreground tracking-tight select-none">
                  Roost
                </span>
              </div>
            </div>

            {/* Circular Profile Avatar */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="w-10 h-10 rounded-full focus:outline-none overflow-hidden hover:opacity-90 active:scale-95 transition-all shrink-0">
                  <Avatar className="w-10 h-10 border border-border bg-muted">
                    {profile?.avatar_url && <AvatarImage src={profile.avatar_url} alt={displayName} />}
                    <AvatarFallback className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 bg-muted">{initials}</AvatarFallback>
                  </Avatar>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="font-normal">
                  <div className="text-[13px] font-medium truncate">{displayName}</div>
                  <div className="text-[11px] text-muted-foreground truncate">{user?.email}</div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setProfileOpen(true)}><User className="w-3.5 h-3.5 mr-2" /> Edit profile</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => navigate({ to: "/settings" })}><Settings className="w-3.5 h-3.5 mr-2" /> Settings</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={handleSignOut} className="text-destructive"><LogOut className="w-3.5 h-3.5 mr-2" /> Sign out</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* Row 2: Search + Actions */}
          <div className="flex items-center gap-[12px] w-full">
            {/* Search Bar */}
            <button
              onClick={() => setOpen(true)}
              className="h-11 flex-1 min-w-[120px] rounded-[14px] bg-muted/40 border border-border px-3 flex items-center gap-2 text-left hover:bg-muted transition-colors focus:outline-none"
            >
              <Search className="w-[18px] h-[18px] text-muted-foreground shrink-0" />
              <span className="text-[12.5px] text-muted-foreground truncate">Search files, tasks, notes...</span>
            </button>

            {/* Action Buttons */}
            <div className="flex items-center gap-[10px] shrink-0">
              <Button
                variant="ghost"
                size="icon"
                onClick={handleNotificationClick}
                className="w-11 h-11 rounded-[14px] bg-muted/50 border border-border flex items-center justify-center text-foreground relative hover:bg-muted transition-colors focus:outline-none touch-target"
              >
                <Bell
                  className={cn(
                    "w-5 h-5 icon-bell-settled",
                    isBellRinging
                      ? "icon-bell-ringing"
                      : isNotificationsActive
                      ? "icon-bell-active-route"
                      : isBellClickLift
                      ? "icon-bell-lift"
                      : ""
                  )}
                />
                {unreadCount > 0 && (
                  <span className="w-2 h-2 bg-emerald-500 rounded-full absolute top-[12px] right-[12px] border border-card" />
                )}
              </Button>

              <button
                onClick={toggle}
                className="w-11 h-11 rounded-[14px] bg-muted/50 border border-border flex items-center justify-center text-foreground hover:bg-muted transition-colors focus:outline-none"
                title="Toggle theme"
              >
                {theme === "dark" ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
              </button>
            </div>
          </div>
        </div>
      </header>

      <UniversalSearchDialog open={open} onOpenChange={setOpen} />
      <ProfileDialog open={profileOpen} onOpenChange={setProfileOpen} />
    </>
  );
}
