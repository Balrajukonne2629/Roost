import { Link, Outlet, createRootRoute } from "@tanstack/react-router";
import { AppLaunchScreen } from "@/components/app-launch-screen";
import { AppShell } from "@/components/app-shell";
import { ErrorBoundary } from "@/components/error-boundary";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { checkRouteAccess } from "@/lib/route-guard";

function NotFoundPage() {
  return (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center gap-3 text-center">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="text-sm text-muted-foreground">The page you requested does not exist.</p>
      <Button asChild>
        <Link to="/">Back to dashboard</Link>
      </Button>
    </div>
  );
}

export const Route = createRootRoute({
  beforeLoad: () => {
    checkRouteAccess();
  },
  notFoundComponent: NotFoundPage,
  component: () => (
    <ErrorBoundary>
      <AppLaunchScreen>
        <AppShell>
          <Outlet />
        </AppShell>
      </AppLaunchScreen>
      <Toaster />
    </ErrorBoundary>
  ),
});
