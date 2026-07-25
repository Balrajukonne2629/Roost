import { Bell, Command, LogOut, Menu, Moon, Plus, Search, Settings, Sun, User } from "lucide-react";
import { useEffect, useState } from "react";
import { useTheme } from "@/lib/theme";
import { Button } from "@/components/ui/button";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useNavigate } from "@tanstack/react-router";
import { openQuickAdd } from "@/lib/hive-store";
import { colorForId, initialsFromName, useAuth } from "@/lib/auth";
import { ProfileDialog } from "./profile-dialog";
import { UniversalSearchDialog } from "./universal-search-dialog";
import { toast } from "sonner";

export function TopBar({ onOpenMobileNav }: { onOpenMobileNav?: () => void } = {}) {
  const { theme, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const navigate = useNavigate();
  const { user, profile, signOut } = useAuth();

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

  const go = (path: string) => { setOpen(false); navigate({ to: path }); };

  const displayName = profile?.full_name || user?.email || "You";
  const initials = initialsFromName(displayName);
  const color = user ? colorForId(user.id) : "oklch(0.7 0.14 250)";

  const handleSignOut = async () => {
    await signOut();
    toast.success("Signed out");
  };

  return (
    <header className="h-12 sticky top-0 z-30 bg-background/85 backdrop-blur border-b flex items-center gap-2 px-2 sm:px-3">
      <Button variant="ghost" size="icon" className="md:hidden h-8 w-8 shrink-0" onClick={onOpenMobileNav}>
        <Menu className="w-4 h-4" />
      </Button>
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 h-8 min-w-0 flex-1 sm:max-w-md px-2.5 rounded-md border bg-muted/40 hover:bg-muted transition-colors text-left"
      >
        <Search className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
        <span className="text-[12.5px] text-muted-foreground flex-1 truncate">Search files, tasks, notes…</span>
        <kbd className="hidden sm:flex text-[10px] text-muted-foreground items-center gap-0.5 border rounded px-1 py-0.5">
          <Command className="w-2.5 h-2.5" />K
        </kbd>
      </button>

      <div className="hidden sm:block flex-1" />

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-[12.5px] px-2">
            <Plus className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Quick add</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel className="text-[11px] text-muted-foreground font-normal">Create</DropdownMenuLabel>
          <DropdownMenuItem onSelect={() => openQuickAdd("task")}>New task<span className="ml-auto text-[10px] text-muted-foreground">⌘N</span></DropdownMenuItem>
          <DropdownMenuItem onSelect={() => openQuickAdd("project")}>New project</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => openQuickAdd("resource")}>Add resource</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => openQuickAdd("announcement")}>Post announcement</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => navigate({ to: "/timer" })}>Start study session</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Button variant="ghost" size="icon" className="h-8 w-8 relative">
        <Bell className="w-3.5 h-3.5" />
      </Button>

      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={toggle} title="Toggle theme">
        {theme === "dark" ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
      </Button>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="rounded-full">
            <Avatar className="w-7 h-7 border">
              {profile?.avatar_url && <AvatarImage src={profile.avatar_url} alt={displayName} />}
              <AvatarFallback className="text-[10px]" style={{ backgroundColor: color + "22", color }}>{initials}</AvatarFallback>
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

      <UniversalSearchDialog open={open} onOpenChange={setOpen} />

      <ProfileDialog open={profileOpen} onOpenChange={setProfileOpen} />
    </header>
  );
}
