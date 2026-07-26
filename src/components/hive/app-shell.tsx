import { Outlet } from "@tanstack/react-router";
import { useState } from "react";
import { Toaster } from "@/components/ui/sonner";
import { AppSidebar, MobileNav } from "./app-sidebar";
import { TopBar } from "./top-bar";
import { QuickAddDialog } from "./quick-add-dialog";
import { AuthScreen } from "./auth-screen";
import { HiveStoreProvider } from "@/lib/hive-store";
import { LiveSessionsProvider } from "@/lib/live-sessions";
import { AuthProvider, useAuth } from "@/lib/auth";
import { VaultProvider } from "@/lib/vault";
import { TodosProvider } from "@/lib/todos";
import { CalendarProvider } from "@/lib/calendar";
import { ChatProvider } from "@/lib/chat";
import { ProjectsProvider } from "@/lib/projects";
import { ChatNotifier } from "./chat-notifier";

import { useAndroidNavigationController } from "@/lib/android-navigation-controller";

export function AppShell() {
  return (
    <AuthProvider>
      <ShellInner />
      <Toaster position="bottom-right" />
    </AuthProvider>
  );
}

function ShellInner() {
  const { session, loading } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  useAndroidNavigationController(mobileOpen, setMobileOpen);

  if (loading) {
    return (
      <div className="min-h-screen grid place-items-center bg-background text-muted-foreground text-[12.5px]">
        Loading…
      </div>
    );
  }

  if (!session) {
    return <AuthScreen />;
  }

  return (
    <LiveSessionsProvider>
      <VaultProvider>
        <TodosProvider>
          <CalendarProvider>
            <ProjectsProvider>
              <ChatProvider>
                <HiveStoreProvider>
                  <div className="min-h-screen flex bg-background text-foreground">
                    <AppSidebar />
                    <MobileNav open={mobileOpen} onOpenChange={setMobileOpen} />
                    <div className="flex-1 flex flex-col min-w-0">
                      <TopBar onOpenMobileNav={() => setMobileOpen(true)} />
                      <main className="flex-1 min-w-0 pb-safe touch-scrolling">
                        <Outlet />
                      </main>
                    </div>
                  </div>
                  <QuickAddDialog />
                  <ChatNotifier />
                </HiveStoreProvider>
              </ChatProvider>
            </ProjectsProvider>
          </CalendarProvider>
        </TodosProvider>
      </VaultProvider>
    </LiveSessionsProvider>
  );
}
