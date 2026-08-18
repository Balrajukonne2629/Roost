import { Link, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard, Timer, Calendar, CheckSquare, FolderKanban, BookOpen,
  HardDrive, Megaphone, MessagesSquare, BarChart3, Sparkles, Settings,
  ChevronsLeft, ChevronsRight, Heart, RotateCw, Download, ShieldAlert, Activity, Users, Bell,
} from "lucide-react";
import { useEffect, useState, type ComponentType } from "react";
import { cn } from "@/lib/utils";
import { useChat } from "@/lib/chat";
import { useNotifications } from "@/lib/services/notification.service";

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
    title: "Organize",
    items: [
      { to: "/calendar", label: "Calendar", icon: Calendar },
      { to: "/tasks", label: "Tasks", icon: CheckSquare },
      { to: "/projects", label: "Projects", icon: FolderKanban },
      { to: "/vault", label: "Knowledge Vault", icon: BookOpen },
    ],
  },
  {
    title: "Connect",
    items: [
      { to: "/chat", label: "Chat", icon: MessagesSquare },
      { to: "/team", label: "Team Presence", icon: Users },
      { to: "/announcements", label: "Announcements", icon: Megaphone },
      { to: "/activity", label: "Activity Feed", icon: Activity },
    ],
  },
  {
    title: "Analyze",
    items: [
      { to: "/analytics", label: "Analytics", icon: BarChart3 },
      { to: "/wellbeing", label: "Study Wellbeing", icon: Heart },
      { to: "/notifications", label: "Notifications", icon: Bell },
    ],
  },
  {
    title: "System",
    items: [
      { to: "/storage", label: "Storage", icon: HardDrive },
      { to: "/sync-center", label: "Sync Center", icon: RotateCw },
      { to: "/offline-downloads", label: "Offline Downloads", icon: Download },
      { to: "/sync-diagnostics", label: "Sync Diagnostics", icon: ShieldAlert },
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

export function AppSidebar() {
  const [override, setOverride] = useState<boolean | null>(null);
  const [autoCollapsed, setAutoCollapsed] = useState(false);
  const pathname = useRouterState({ select: s => s.location.pathname });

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
      className="hidden md:flex shrink-0 h-screen sticky top-0 flex-col border-r bg-sidebar text-sidebar-foreground transition-[width] duration-200"
    >
      <div className="h-12 flex items-center gap-2 px-3 border-b shrink-0">
        <div className="w-6 h-6 rounded-md bg-primary/15 border border-primary/30 grid place-items-center text-primary text-[11px] font-bold">R</div>
        {!collapsed && <span className="text-sm font-semibold tracking-tight">Roost</span>}
      </div>

      <nav className="flex-1 py-2 px-2 space-y-2 overflow-y-auto">
        {navGroups.map((group, gIdx) => (
          <div key={group.title} className="space-y-0.5">
            {!collapsed ? (
              <div className="px-2 pt-1.5 pb-1 text-[10px] uppercase font-bold tracking-wider text-muted-foreground/60 select-none">
                {group.title}
              </div>
            ) : (
              gIdx > 0 && <div className="my-1.5 border-t border-border/40" />
            )}
            {group.items.map((item) => {
              const active = pathname === item.to || (item.to !== "/" && pathname.startsWith(item.to));
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={cn(
                    "group flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] transition-colors relative font-medium",
                    active
                      ? "bg-sidebar-accent text-sidebar-accent-foreground font-semibold"
                      : "text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
                    collapsed && "justify-center px-0"
                  )}
                  title={collapsed ? item.label : undefined}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {!collapsed && <span className="truncate flex-1">{item.label}</span>}
                  {item.to === "/chat" && <ChatUnreadBadge collapsed={collapsed} />}
                  {item.to === "/notifications" && <NotificationUnreadBadge collapsed={collapsed} />}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Settings pinned at bottom of navigation */}
      <div className="p-2 border-t border-border/60 shrink-0">
        <Link
          to={settingsItem.to}
          className={cn(
            "group flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] transition-colors relative font-medium",
            pathname.startsWith("/settings")
              ? "bg-sidebar-accent text-sidebar-accent-foreground font-semibold"
              : "text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
            collapsed && "justify-center px-0"
          )}
          title={collapsed ? settingsItem.label : undefined}
        >
          <Settings className="w-4 h-4 shrink-0" />
          {!collapsed && <span className="truncate flex-1">Settings</span>}
        </Link>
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
  return (
    <>
      {open && <div className="md:hidden fixed inset-0 z-40 bg-black/40 backdrop-blur-xs" onClick={() => onOpenChange(false)} />}
      <aside
        className={cn(
          "md:hidden fixed inset-y-0 left-0 z-50 w-72 max-w-[80vw] bg-sidebar text-sidebar-foreground border-r flex flex-col pt-safe pb-safe transition-transform duration-200 ease-in-out touch-scrolling",
          open ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="h-14 flex items-center gap-2.5 px-4 border-b">
          <div className="w-7 h-7 rounded-md bg-primary/15 border border-primary/30 grid place-items-center text-primary text-xs font-bold">R</div>
          <span className="text-base font-semibold tracking-tight">Roost</span>
        </div>
        <nav className="flex-1 py-3 px-2.5 space-y-1 overflow-y-auto">
          {nav.map(item => {
            const active = pathname === item.to || (item.to !== "/" && pathname.startsWith(item.to));
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => onOpenChange(false)}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm min-h-[44px] transition-colors touch-target",
                  active ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
                    : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 active:bg-sidebar-accent/80"
                )}
              >
                <Icon className="w-4.5 h-4.5 shrink-0" />
                <span className="truncate flex-1">{item.label}</span>
                {item.to === "/chat" && <ChatUnreadBadge collapsed={false} />}
                {item.to === "/notifications" && <NotificationUnreadBadge collapsed={false} />}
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
