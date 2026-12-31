import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { useTeam } from "@/hooks/use-team";
import { useVault } from "@/hooks/use-vault";
import { parseSafeHttpUrl } from "@/lib/safe-url";

export const Route = createFileRoute("/vault")({
  component: VaultPage,
});

function VaultPage() {
  const { user } = useAuth();
  const { team, isAdmin } = useTeam(user?.id, user?.email);
  const {
    items: vaultItems,
    isLoading,
    isError,
    retry,
    hasMore: hasMoreVault,
    isFetchingMore: isFetchingMoreVault,
    loadMore: loadMoreVault,
    createItem,
    openItem,
    deleteItem,
  } = useVault(team?.id, user?.id);

  const [vTitle, setVTitle] = useState("");
  const [vUrl, setVUrl] = useState("");

  if (!user || !team) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-border bg-card p-5">
        <p className="text-sm text-muted-foreground">Sign in and join a team to collaborate.</p>
        <Button asChild className="mt-3">
          <Link to={!user ? "/auth" : "/onboarding"}>{!user ? "Sign in" : "Onboarding"}</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="page-heading">Vault</h1>
      <form
        className="flex flex-wrap gap-2 rounded-xl border border-border bg-card p-4"
        onSubmit={(e) => {
          e.preventDefault();
          const safeUrl = parseSafeHttpUrl(vUrl);
          if (!safeUrl) {
            toast.error("URL must start with http:// or https://");
            return;
          }
          void createItem({ kind: "link", title: vTitle, url: safeUrl })
            .then(() => {
              toast.success("Saved to vault");
              setVTitle("");
              setVUrl("");
            })
            .catch((err) => toast.error(err.message));
        }}
      >
        <Input
          required
          placeholder="Resource title"
          className="min-w-40 flex-1"
          value={vTitle}
          onChange={(e) => setVTitle(e.target.value)}
        />
        <Input
          required
          type="url"
          placeholder="https://…"
          className="min-w-40 flex-1"
          value={vUrl}
          onChange={(e) => setVUrl(e.target.value)}
        />
        <Button type="submit">Add link</Button>
      </form>

      {isLoading ? (
        <p role="status">Loading Vault…</p>
      ) : isError ? (
        <div role="alert" className="flex items-center justify-between gap-2">
          Could not load Vault items.
          <Button variant="outline" onClick={() => void retry()}>Retry</Button>
        </div>
      ) : vaultItems.length === 0 ? (
        <p className="text-sm text-muted-foreground">No resources in this Vault yet.</p>
      ) : null}
      {vaultItems.map((v) => (
        <div
          key={v.id}
          className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card p-4 text-sm"
        >
          <div className="min-w-0 wrap-anywhere">
            <div className="font-medium">{v.title}</div>
            <div className="text-xs text-muted-foreground">{v.folder}</div>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => void openItem(v).catch((e) => toast.error(e.message))}
            >
              Open
            </Button>
            {(v.uploader_id === user.id || isAdmin) && (
              <Button
                size="sm"
                variant="destructive"
                onClick={() => void deleteItem(v.id).catch((e) => toast.error(e.message))}
              >
                Delete
              </Button>
            )}
          </div>
        </div>
      ))}
      {hasMoreVault && !isError && (
        <Button
          size="sm"
          variant="outline"
          className="w-full"
          disabled={isFetchingMoreVault}
          onClick={() => void loadMoreVault()}
        >
          {isFetchingMoreVault ? "Loading…" : "Load more"}
        </Button>
      )}
    </div>
  );
}
