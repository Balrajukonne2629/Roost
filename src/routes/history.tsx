import { createFileRoute } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useSessions } from "@/hooks/use-sessions";

export const Route = createFileRoute("/history")({
  component: HistoryPage,
});

function HistoryPage() {
  const { user } = useAuth();
  const { sessions, isLoading, hasMore, isFetchingMore, loadMore } = useSessions(
    user?.id,
    undefined
  );

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="rounded-xl border border-border bg-card p-5">
        <h1 className="text-lg font-semibold">Personal Study History (Read-Only)</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Your own study sessions remain readable here even when you are not in a team.
        </p>
      </div>
      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading history…</p>
      ) : sessions.length === 0 ? (
        <p className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
          No past sessions recorded.
        </p>
      ) : (
        <div className="space-y-2">
          {sessions.map((s) => (
            <div key={s.id} className="rounded-xl border border-border bg-card p-4 text-sm">
              <div className="font-medium">{s.subject}</div>
              <div className="text-xs text-muted-foreground">
                {Math.round(s.focus_seconds / 60)}m focus · {new Date(s.started_at).toLocaleString()}
              </div>
            </div>
          ))}
          {hasMore && (
            <Button
              variant="outline"
              className="w-full"
              disabled={isFetchingMore}
              onClick={() => void loadMore()}
            >
              {isFetchingMore ? "Loading…" : "Load more"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
