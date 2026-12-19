import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { MemberBadge } from "@/components/member-badge";
import { useAuth } from "@/hooks/use-auth";
import { useChat } from "@/hooks/use-chat";
import { useTeamSearch } from "@/hooks/use-search";
import { useTeam } from "@/hooks/use-team";
import { useTeamProfiles } from "@/hooks/use-team-profiles";
import { useVault } from "@/hooks/use-vault";
import { parseSafeHttpUrl } from "@/lib/safe-url";

export const Route = createFileRoute("/chat")({
  component: ChatAndCollabPage,
});

function ChatAndCollabPage() {
  const { user } = useAuth();
  const { team, isAdmin } = useTeam(user?.id, user?.email);
  const { getMember } = useTeamProfiles(team?.id, user?.id);
  const {
    messages,
    hasOlderMessages,
    isFetchingOlderMessages,
    loadOlderMessages,
    announcements,
    hasMoreAnnouncements,
    isFetchingMoreAnnouncements,
    loadMoreAnnouncements,
    sendMessage,
    togglePin,
    createAnnouncement,
  } = useChat(team?.id, user?.id);
  const {
    items: vaultItems,
    hasMore: hasMoreVault,
    isFetchingMore: isFetchingMoreVault,
    loadMore: loadMoreVault,
    createItem,
    openItem,
    deleteItem,
  } = useVault(team?.id, user?.id);
  const { results, searching, search } = useTeamSearch(team?.id);

  const [msg, setMsg] = useState("");
  const [annTitle, setAnnTitle] = useState("");
  const [annBody, setAnnBody] = useState("");
  const [vTitle, setVTitle] = useState("");
  const [vUrl, setVUrl] = useState("");
  const [searchQ, setSearchQ] = useState("");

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
      <Tabs defaultValue="chat">
        <TabsList>
          <TabsTrigger value="chat">Chat</TabsTrigger>
          <TabsTrigger value="announcements">Announcements ({announcements.length})</TabsTrigger>
          <TabsTrigger value="vault">Vault ({vaultItems.length})</TabsTrigger>
          <TabsTrigger value="search">Search</TabsTrigger>
        </TabsList>

        <TabsContent value="chat" className="space-y-3">
          <div className="space-y-2 rounded-xl border border-border bg-card p-4">
            {hasOlderMessages && (
              <Button
                size="sm"
                variant="outline"
                className="w-full"
                disabled={isFetchingOlderMessages}
                onClick={() => void loadOlderMessages()}
              >
                {isFetchingOlderMessages ? "Loading…" : "Load older"}
              </Button>
            )}
            {messages.length === 0 && (
              <p className="text-sm text-muted-foreground">No messages yet.</p>
            )}
            {messages.map((m) => (
              <div key={m.id} className="flex items-start justify-between gap-2 text-sm">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <MemberBadge member={getMember(m.user_id)} />
                  <span className="break-words">{m.body}</span>
                  {m.is_pinned && (
                    <Badge variant="secondary">
                      Pinned
                    </Badge>
                  )}
                </div>
                {(m.user_id === user.id || isAdmin) && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void togglePin({ id: m.id, isPinned: m.is_pinned })}
                  >
                    {m.is_pinned ? "Unpin" : "Pin"}
                  </Button>
                )}
              </div>
            ))}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!msg.trim()) return;
              void sendMessage(msg)
                .then(() => setMsg(""))
                .catch((err) => toast.error(err.message));
            }}
          >
            <Input value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Message team…" />
            <Button type="submit">Send</Button>
          </form>
        </TabsContent>

        <TabsContent value="announcements" className="space-y-3">
          <form
            className="space-y-2 rounded-xl border border-border bg-card p-4"
            onSubmit={(e) => {
              e.preventDefault();
              void createAnnouncement({ title: annTitle, body: annBody })
                .then(() => {
                  toast.success("Announcement posted");
                  setAnnTitle("");
                  setAnnBody("");
                })
                .catch((err) => toast.error(err.message));
            }}
          >
            <Input
              required
              placeholder="Announcement title"
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
            />
            <Textarea
              required
              placeholder="Details…"
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
            />
            <Button type="submit">Post announcement</Button>
          </form>
          {announcements.map((a) => (
            <div key={a.id} className="rounded-xl border border-border bg-card p-4 text-sm">
              <div className="font-semibold">{a.title}</div>
              <p className="mt-1 text-muted-foreground">{a.body}</p>
            </div>
          ))}
          {hasMoreAnnouncements && (
            <Button
              size="sm"
              variant="outline"
              className="w-full"
              disabled={isFetchingMoreAnnouncements}
              onClick={() => void loadMoreAnnouncements()}
            >
              {isFetchingMoreAnnouncements ? "Loading…" : "Load more"}
            </Button>
          )}
        </TabsContent>

        <TabsContent value="vault" className="space-y-3">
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

          {vaultItems.map((v) => (
            <div
              key={v.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card p-4 text-sm"
            >
              <div>
                <div className="font-medium">{v.title}</div>
                <div className="text-xs text-muted-foreground">{v.folder}</div>
              </div>
              <div className="flex gap-2">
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
          {hasMoreVault && (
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
        </TabsContent>

        <TabsContent value="search" className="space-y-3">
          <div className="flex gap-2">
            <Input
              value={searchQ}
              onChange={(e) => {
                setSearchQ(e.target.value);
                void search(e.target.value).catch((err) => toast.error(err.message));
              }}
              placeholder="Search tasks, events, vault, chat, members…"
            />
          </div>
          {searching && <p className="text-xs text-muted-foreground">Searching…</p>}
          <div className="space-y-2">
            {results.map((r) => (
              <Link
                key={`${r.entity_type}-${r.entity_id}`}
                to={r.target_path as "/"}
                className="flex items-center justify-between rounded-xl border border-border bg-card p-3 text-sm hover:bg-accent"
              >
                <div>
                  <div className="font-medium">{r.title}</div>
                  <div className="text-xs text-muted-foreground">{r.subtitle}</div>
                </div>
                <Badge variant="outline">{r.entity_type}</Badge>
              </Link>
            ))}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
