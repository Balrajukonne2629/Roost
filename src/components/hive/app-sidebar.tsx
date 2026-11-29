import { Link, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard, Timer, CheckSquare, FolderKanban,
  HardDrive, Megaphone, MessagesSquare, BarChart3, Sparkles, Settings,
  ChevronsLeft, ChevronsRight, Heart, RotateCw, Download, ShieldAlert, Activity, Users, Bell,
} from "lucide-react";
import { VaultBookNavIcon, CalendarNavIcon } from "./nav-icons";
import { useEffect, useRef, useState, type ComponentType } from "react";
import { cn } from "@/lib/utils";
import { useChat } from "@/lib/chat";
import { useNotifications } from "@/lib/services/notification.service";
import { useNavAnimation } from "@/lib/nav-animation";

export type NavItem = {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
};

export type NavGroup = {
  title: string;
  items: NavItem[];
};

export const navGroups: NavGroup[] = [
  {
    title: "Focus",
    items: [
      { to: "/", label: "Dashboard", icon: LayoutDashboard },
      { to: "/timer", label: "Study Timer", icon: Timer },
    ],
  },
  {
    title: "Work",
    items: [
      { to: "/work", label: "Work Hub", icon: CheckSquare },
      { to: "/calendar", label: "Calendar", icon: CalendarNavIcon },
    ],
  },
  {
    title: "Knowledge",
    items: [
      { to: "/vault", label: "Knowledge Vault", icon: VaultBookNavIcon },
    ],
  },
  {
    title: "Connect",
    items: [
      { to: "/chat", label: "Chat", icon: MessagesSquare },
      { to: "/team", label: "Team Hub", icon: Users },
    ],
  },
  {
    title: "Analyze",
    items: [
      { to: "/analytics", label: "Analytics", icon: BarChart3 },
      { to: "/wellbeing", label: "Study Wellbeing", icon: Heart },
    ],
  },
  {
    title: "System",
    items: [
      { to: "/assistant", label: "AI Assistant", icon: Sparkles },
    ],
  },
];

export const settingsItem: NavItem = { to: "/settings", label: "Settings", icon: Settings };

// Preserved flat array export for full backward compatibility
export const nav: NavItem[] = [
  ...navGroups.flatMap((g) => g.items),
  settingsItem,
];

function getIconMotionClass(to: string): string {
  switch (to) {
    case "/vault": return "icon-vault";
    case "/chat": return "icon-chat";
    case "/analytics": return "icon-analytics";
    case "/timer": return "icon-timer";
    case "/calendar": return "icon-calendar";
    case "/work": return "icon-work";
    case "/team": return "icon-team";
    case "/wellbeing": return "icon-wellbeing";
    case "/assistant": return "icon-assistant";
    case "/settings": return "icon-settings";
    default: return "";
  }
}

export function AppSidebar() {
  const [override, setOverride] = useState<boolean | null>(null);
  const [autoCollapsed, setAutoCollapsed] = useState(false);
  const pathname = useRouterState({ select: s => s.location.pathname });
  const { animatingRoute, triggerNavAnimation, cancelNavAnimation } = useNavAnimation();
  const [workJustEntered, setWorkJustEntered] = useState(false);
  const prevPathnameRef = useRef<string | null>(null);

  useEffect(() => {
    const isWork = pathname === "/work" || pathname.startsWith("/work");
    const wasWork = prevPathnameRef.current === "/work" || (prevPathnameRef.current !== null && prevPathnameRef.current.startsWith("/work"));

    if (isWork && !wasWork) {
      setWorkJustEntered(true);
      const timer = setTimeout(() => {
        setWorkJustEntered(false);
      }, 480);
      return () => clearTimeout(timer);
    } else if (!isWork) {
      setWorkJustEntered(false);
    }
    prevPathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1279.98px)");
    const upd = () => { setAutoCollapsed(mq.matches); setOverride(null); };
    upd();
    mq.addEventListener("change", upd);
    return () => mq.removeEventListener("change", upd);
  }, []);

  const collapsed = override ?? autoCollapsed;

  return (
    <aside
      style={{ width: collapsed ? 60 : 232 }}
      className="hidden md:flex shrink-0 h-screen sticky top-0 flex-col border-r bg-sidebar text-sidebar-foreground transition-[width] duration-200 overflow-hidden select-none"
    >
      <div className="h-12 flex items-center gap-2 px-3 border-b shrink-0">
        <div className="w-6 h-6 rounded-md bg-primary/15 border border-primary/30 grid place-items-center text-primary text-[11px] font-bold">R</div>
        {!collapsed && <span className="text-sm font-semibold tracking-tight">Roost</span>}
      </div>

      <nav className="flex-1 py-1.5 px-2 space-y-1.5 overflow-hidden flex flex-col justify-between">
        <div className="space-y-1.5">
          {navGroups.map((group, gIdx) => (
            <div key={group.title} className="space-y-0.5">
              {!collapsed ? (
                <div className="px-2 pt-1 pb-0.5 text-[10px] uppercase font-bold tracking-wider text-muted-foreground/60 select-none">
                  {group.title}
                </div>
              ) : (
                gIdx > 0 && <div className="my-1 border-t border-border/40" />
              )}
              {group.items.map((item) => {
                const active = pathname === item.to || (item.to !== "/" && pathname.startsWith(item.to));
                const isAnimating = animatingRoute === item.to || (item.to === "/work" && workJustEntered);
                const Icon = item.icon;
                const motionClass = getIconMotionClass(item.to);

                const handleClick = () => {
                  // Only animate on intentional navigation; do not replay on already-active route
                  if (!active) {
                    triggerNavAnimation(item.to);
                  }
                };

                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={handleClick}
                    className={cn(
                      "group flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] transition-colors relative font-medium",
                      active
                        ? "bg-sidebar-accent text-sidebar-accent-foreground font-semibold"
                        : "nav-item-inactive text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground active:scale-[0.98]",
                      collapsed && "justify-center px-0"
                    )}
                    title={collapsed ? item.label : undefined}
                  >
                    <Icon className={cn("w-4 h-4 shrink-0 transition-transform", motionClass, active && "nav-icon-active", isAnimating && "nav-icon-animating")} />
                    {!collapsed && <span className="truncate flex-1">{item.label}</span>}
                    {item.to === "/chat" && <ChatUnreadBadge collapsed={collapsed} />}
                  </Link>
                );
              })}
            </div>
          ))}
        </div>
      </nav>

      {/* Settings pinned at bottom of navigation */}
      <div className="p-2 border-t border-border/60 shrink-0">
        {(() => {
          const settingsActive = pathname.startsWith("/settings");
          const isSettingsAnimating = animatingRoute === settingsItem.to;
          const handleSettingsClick = () => {
            if (!settingsActive) {
              triggerNavAnimation(settingsItem.to);
            }
          };

          return (
            <Link
              to={settingsItem.to}
              onClick={handleSettingsClick}
              className={cn(
                "group flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] transition-colors relative font-medium",
                settingsActive
                  ? "bg-sidebar-accent text-sidebar-accent-foreground font-semibold"
                  : "nav-item-inactive text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground active:scale-[0.98]",
                collapsed && "justify-center px-0"
              )}
              title={collapsed ? settingsItem.label : undefined}
            >
              <Settings className={cn("w-4 h-4 shrink-0 transition-transform icon-settings", settingsActive && "nav-icon-active", isSettingsAnimating && "nav-icon-animating")} />
              {!collapsed && <span className="truncate flex-1">Settings</span>}
            </Link>
          );
        })()}
      </div>

      <button
        onClick={() => setOverride(!collapsed)}
        className="h-10 border-t flex items-center justify-center gap-2 text-xs text-muted-foreground hover:bg-sidebar-accent/50 transition-colors shrink-0"
      >
        {collapsed ? <ChevronsRight className="w-4 h-4" /> : (<><ChevronsLeft className="w-4 h-4" /><span>Collapse</span></>)}
      </button>
    </aside>
  );
}

export function MobileNav({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const pathname = useRouterState({ select: s => s.location.pathname });
  const { animatingRoute, triggerNavAnimation } = useNavAnimation();
  const [workJustEntered, setWorkJustEntered] = useState(false);
  const prevPathnameRef = useRef<string | null>(null);

  useEffect(() => {
    const isWork = pathname === "/work" || pathname.startsWith("/work");
    const wasWork = prevPathnameRef.current === "/work" || (prevPathnameRef.current !== null && prevPathnameRef.current.startsWith("/work"));

    if (isWork && !wasWork) {
      setWorkJustEntered(true);
      const timer = setTimeout(() => {
        setWorkJustEntered(false);
      }, 480);
      return () => clearTimeout(timer);
    } else if (!isWork) {
      setWorkJustEntered(false);
    }
    prevPathnameRef.current = pathname;
  }, [pathname]);

  return (
    <>
      {open && <div className="md:hidden fixed inset-0 z-40 bg-black/40 backdrop-blur-xs" onClick={() => onOpenChange(false)} />}
      <aside
        className={cn(
          "md:hidden fixed inset-y-0 left-0 z-50 w-72 max-w-[80vw] bg-sidebar text-sidebar-foreground border-r flex flex-col pt-safe pb-safe transition-transform duration-200 ease-in-out touch-scrolling overflow-hidden",
          open ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="h-14 flex items-center gap-2.5 px-4 border-b shrink-0">
          <div className="w-7 h-7 rounded-md bg-primary/15 border border-primary/30 grid place-items-center text-primary text-xs font-bold">R</div>
          <span className="text-base font-semibold tracking-tight">Roost</span>
        </div>
        <nav className="flex-1 py-2 px-2.5 space-y-1 overflow-y-auto">
          {nav.map(item => {
            const active = pathname === item.to || (item.to !== "/" && pathname.startsWith(item.to));
            const isAnimating = animatingRoute === item.to || (item.to === "/work" && workJustEntered);
            const Icon = item.icon;
            const motionClass = getIconMotionClass(item.to);

            const handleClick = () => {
              if (!active) {
                triggerNavAnimation(item.to);
              }
              onOpenChange(false);
            };

            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={handleClick}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm min-h-[40px] transition-colors touch-target",
                  active
                    ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
                    : "nav-item-inactive text-sidebar-foreground/80 hover:bg-sidebar-accent/60 active:scale-[0.98]"
                )}
              >
                <Icon className={cn("w-4.5 h-4.5 shrink-0 transition-transform", motionClass, active && "nav-icon-active", isAnimating && "nav-icon-animating")} />
                <span className="truncate flex-1">{item.label}</span>
                {item.to === "/chat" && <ChatUnreadBadge collapsed={false} />}
              </Link>
            );
          })}
        </nav>
      </aside>
    </>
  );
}

function ChatUnreadBadge({ collapsed }: { collapsed: boolean }) {
  const { unread } = useChat();
  if (!unread) return null;
  const label = unread > 99 ? "99+" : String(unread);
  if (collapsed) {
    return (
      <span className="absolute top-0.5 right-0.5 min-w-[14px] h-[14px] px-1 rounded-full bg-destructive text-destructive-foreground text-[9px] font-semibold grid place-items-center">
        {unread > 9 ? "9+" : label}
      </span>
    );
  }
  return (
    <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-destructive text-destructive-foreground text-[10px] font-semibold grid place-items-center">
      {label}
    </span>
  );
}

function NotificationUnreadBadge({ collapsed }: { collapsed: boolean }) {
  const { unreadCount } = useNotifications();
  if (!unreadCount) return null;
  const label = unreadCount > 99 ? "99+" : String(unreadCount);
  if (collapsed) {
    return (
      <span className="absolute top-0.5 right-0.5 min-w-[14px] h-[14px] px-1 rounded-full bg-emerald-600 text-white text-[9px] font-semibold grid place-items-center">
        {unreadCount > 9 ? "9+" : label}
      </span>
    );
  }
  return (
    <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-emerald-600 text-white text-[10px] font-semibold grid place-items-center">
      {label}
    </span>
  );
}
