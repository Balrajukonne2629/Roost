import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/use-auth";
import { useNotifications } from "@/hooks/use-notifications";

export const Route = createFileRoute("/notifications")({
  component: NotificationsPage,
});

const PREF_TYPES = [
  { type: "checkpoint", label: "Timer checkpoints" },
  { type: "calendar_reminder", label: "Calendar reminders" },
  { type: "task_due", label: "Task due dates" },
  { type: "mention", label: "Chat mentions & announcements" },
];

function NotificationsPage() {
  const { user } = useAuth();
  const { notifications, hasMore, isFetchingMore, loadMore, preferences, markRead, setPreference } =
    useNotifications(user?.id);

  if (!user) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-border bg-card p-5">
        <p className="text-sm text-muted-foreground">Sign in to view notifications.</p>
        <Button asChild className="mt-3">
          <Link to="/auth">Sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="page-heading">Notifications</h1>
      <section className="space-y-3 rounded-xl border border-border bg-card p-5">
        <h2 className="text-base font-semibold">Preferences</h2>
        {PREF_TYPES.map(({ type, label }) => {
          const pref = preferences.find((p) => p.type === type);
          const enabled = pref ? pref.enabled : true;
          return (
            <div key={type} className="flex items-center justify-between text-sm">
              <span>{label}</span>
              <Switch
                checked={enabled}
                onCheckedChange={(v) =>
                  void setPreference({ type, enabled: v })
                    .then(() => toast.success("Preference saved"))
                    .catch((e) => toast.error(e.message))
                }
              />
            </div>
          );
        })}
      </section>

      <section className="space-y-2 rounded-xl border border-border bg-card p-5">
        <h2 className="text-base font-semibold">Inbox ({notifications.length})</h2>
        {notifications.length === 0 ? (
          <p className="text-sm text-muted-foreground">You are all caught up.</p>
        ) : (
          notifications.map((n) => (
            <div
              key={n.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm"
            >
              <Link to={n.target_path as "/"} className="min-w-0 flex-1">
                <div className="font-medium">{n.title}</div>
                {n.body && <p className="text-xs text-muted-foreground">{n.body}</p>}
              </Link>
              {!n.read_at && (
                <Button size="sm" variant="outline" onClick={() => void markRead(n.id)}>
                  Mark read
                </Button>
              )}
            </div>
          ))
        )}
        {hasMore && (
          <Button
            size="sm"
            variant="outline"
            className="w-full"
            disabled={isFetchingMore}
            onClick={() => void loadMore()}
          >
            {isFetchingMore ? "Loading…" : "Load more"}
          </Button>
        )}
      </section>
    </div>
  );
}
