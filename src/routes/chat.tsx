import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { Send, Paperclip, Smile, X, Reply, Pin, PinOff, Pencil, Trash2, Copy, MoreHorizontal, Search, Download, Image as ImageIcon, FileText, Check, ArrowLeft, Loader2, MessageSquare } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { EmojiPicker } from "@/components/hive/emoji-picker";
import { useChat, type ChatMessage, type ChatAttachment } from "@/lib/chat";
import { useAuth, initialsFromName, colorForId } from "@/lib/auth";
import { useLiveSessions, type Member } from "@/lib/live-sessions";
import { AnnouncementsPage } from "./announcements";
import { Megaphone } from "lucide-react";

interface ChatSearch {
  tab?: "chat" | "announcements";
  [key: string]: unknown;
}

export const Route = createFileRoute("/chat")({
  validateSearch: (search: Record<string, unknown>): ChatSearch => {
    return {
      ...search,
      tab: search.tab === "announcements" ? "announcements" : "chat",
    };
  },
  head: () => ({ meta: [{ title: "Team Chat · Roost" }, { name: "description", content: "Realtime team chat, announcements, replies, reactions, and file sharing." }] }),
  component: ChatPage,
});

const QUICK_REACTIONS = ["👍", "❤️", "😂", "🔥", "🎉", "😍", "😢", "😎"];

function formatTime(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return `Yesterday · ${d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
  return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function dayLabel(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return "Today";
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
}

// linkify + mentions renderer
function renderContent(content: string, members: Member[], meId: string | null) {
  if (!content) return null;
  const nodes: React.ReactNode[] = [];
  // Combine token regex for urls and @mentions.
  const urlRe = /(https?:\/\/[^\s]+)/g;
  const mentionRe = /@([A-Za-z][A-Za-z0-9._-]{1,30})/g;
  const combined = new RegExp(`${urlRe.source}|${mentionRe.source}`, "g");
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = combined.exec(content))) {
    if (match.index > lastIndex) nodes.push(content.slice(lastIndex, match.index));
    const token = match[0];
    if (token.startsWith("http")) {
      nodes.push(
        <a key={`u${key++}`} href={token} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2 break-all">
          {token}
        </a>,
      );
    } else {
      const handle = token.slice(1).toLowerCase();
      const m = members.find((mm) => mm.name.toLowerCase().replace(/\s+/g, "") === handle.replace(/\s+/g, "")
        || mm.name.split(" ")[0]?.toLowerCase() === handle);
      const isMe = m && meId && m.user_id === meId;
      nodes.push(
        <span
          key={`m${key++}`}
          className={cn(
            "px-1 rounded font-medium",
            isMe ? "bg-primary/25 text-primary" : "bg-primary/10 text-primary",
          )}
        >
          @{m?.name.split(" ")[0] ?? handle}
        </span>,
      );
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < content.length) nodes.push(content.slice(lastIndex));
  return nodes;
}

function ChatPage() {
  const search = useSearch({ from: "/chat" });
  const navigate = useNavigate({ from: "/chat" });
  const [activeTab, setActiveTab] = useState<"chat" | "announcements">(() =>
    search.tab === "announcements" ? "announcements" : "chat"
  );

  useEffect(() => {
    setActiveTab(search.tab === "announcements" ? "announcements" : "chat");
  }, [search.tab]);

  const selectTab = (tab: "chat" | "announcements") => {
    setActiveTab(tab);
    setMobileOpen(true);
    void navigate({ search: (prev: Record<string, unknown>) => ({ ...prev, tab }) });
  };

  const { user } = useAuth();
  const { members, me } = useLiveSessions();
  const chat = useChat();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ChatMessage | null>(null);

  const otherMembers = useMemo(() => members.filter((m) => m.user_id !== user?.id), [members, user?.id]);
  const onlineCount = members.filter((m) => m.online).length;

  const lastMsg = chat.messages[chat.messages.length - 1] ?? null;
  const pinnedMessages = useMemo(() => chat.messages.filter((m) => m.pinned).slice(-5).reverse(), [chat.messages]);

  const filteredMessages = useMemo(() => {
    if (!searchQ.trim()) return chat.messages;
    const q = searchQ.toLowerCase();
    return chat.messages.filter((m) => {
      if (m.content.toLowerCase().includes(q)) return true;
      const sender = members.find((mm) => mm.user_id === m.sender_id);
      if (sender && sender.name.toLowerCase().includes(q)) return true;
      if (m.attachments.some((a) => a.name.toLowerCase().includes(q))) return true;
      const d = new Date(m.created_at).toLocaleDateString().toLowerCase();
      if (d.includes(q)) return true;
      return false;
    });
  }, [chat.messages, searchQ, members]);

  // Mark read when viewing chat
  useEffect(() => {
    if (activeTab === "chat") {
      void chat.markRead();
      const iv = setInterval(() => { void chat.markRead(); }, 15_000);
      return () => clearInterval(iv);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat.messages.length, activeTab]);

  // Autoscroll to bottom on new messages
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const initialScrollDone = useRef(false);
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    if (!initialScrollDone.current) {
      el.scrollTop = el.scrollHeight;
      initialScrollDone.current = true;
      return;
    }
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 200;
    if (nearBottom) bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chat.messages.length]);

  // Infinite scroll: load older on top scroll
  const onScroll = () => {
    const el = scrollerRef.current;
    if (!el) return;
    if (el.scrollTop < 60 && chat.hasMore) {
      const prevH = el.scrollHeight;
      void chat.loadOlder().then(() => {
        requestAnimationFrame(() => {
          if (!scrollerRef.current) return;
          scrollerRef.current.scrollTop = scrollerRef.current.scrollHeight - prevH;
        });
      });
    }
  };

  return (
    <div className="h-[calc(100vh-3rem)] flex bg-background">
      {/* Left panel */}
      <aside
        className={cn(
          "w-full sm:w-[300px] shrink-0 border-r flex-col bg-muted/20",
          mobileOpen ? "hidden sm:flex" : "flex",
        )}
      >
        <div className="h-11 px-3 flex items-center justify-between border-b">
          <div className="text-[13px] font-semibold tracking-tight">Channels & Updates</div>
        </div>
        <div className="p-2 space-y-1.5 overflow-y-auto flex-1">
          {/* Team Chat Channel Button */}
          <button
            onClick={() => selectTab("chat")}
            className={cn(
              "w-full text-left hive-card p-3 hover:border-primary/40 hover:bg-accent/40 transition-colors flex items-start gap-2.5",
              activeTab === "chat" && "border-primary/40 bg-accent/30 ring-1 ring-primary/20"
            )}
          >
            <div className="w-9 h-9 rounded-lg bg-primary/15 text-primary border border-primary/25 grid place-items-center shrink-0">
              <MessageSquare className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[13px] font-medium truncate">Team Chat</div>
                {lastMsg && <div className="text-[10.5px] text-muted-foreground shrink-0">{formatTime(lastMsg.created_at)}</div>}
              </div>
              <div className="flex items-center justify-between gap-2 mt-0.5">
                <div className="text-[11.5px] text-muted-foreground truncate">
                  {lastMsg ? (lastMsg.content || (lastMsg.attachments.length ? "📎 Attachment" : "…")) : "No messages yet"}
                </div>
                {chat.unread > 0 && (
                  <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-destructive text-destructive-foreground text-[10px] font-semibold grid place-items-center shrink-0">
                    {chat.unread > 99 ? "99+" : chat.unread}
                  </span>
                )}
              </div>
              <div className="text-[10.5px] text-muted-foreground mt-1 flex items-center gap-1">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-status-studying" />
                {onlineCount} online · {members.length} members
              </div>
            </div>
          </button>

          {/* Announcements Channel Button */}
          <button
            onClick={() => selectTab("announcements")}
            className={cn(
              "w-full text-left hive-card p-3 hover:border-primary/40 hover:bg-accent/40 transition-colors flex items-start gap-2.5",
              activeTab === "announcements" && "border-primary/40 bg-accent/30 ring-1 ring-primary/20"
            )}
          >
            <div className="w-9 h-9 rounded-lg bg-amber-500/15 text-amber-600 border border-amber-500/25 grid place-items-center shrink-0">
              <Megaphone className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[13px] font-medium truncate">Announcements</div>
              </div>
              <div className="text-[11.5px] text-muted-foreground truncate mt-0.5">
                Workspace notices & pinned posts
              </div>
            </div>
          </button>
        </div>
      </aside>

      {/* Right panel: Announcements View */}
      {activeTab === "announcements" ? (
        <section className={cn("flex-1 min-w-0 flex flex-col overflow-y-auto", mobileOpen ? "flex" : "hidden sm:flex")}>
          <div className="h-11 px-3 border-b flex items-center gap-2 shrink-0 bg-background/80 backdrop-blur-xs sticky top-0 z-10">
            <Button variant="ghost" size="icon" className="h-7 w-7 sm:hidden" onClick={() => setMobileOpen(false)}>
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <div className="flex-1 min-w-0">
              <div className="text-[13px] font-semibold tracking-tight truncate">Announcements</div>
              <div className="text-[10.5px] text-muted-foreground truncate">
                Official workspace posts and updates
              </div>
            </div>
          </div>
          <div className="flex-1">
            <AnnouncementsPage />
          </div>
        </section>
      ) : (
      /* Right panel: Team Chat View */
      <section className={cn("flex-1 min-w-0 flex-col", mobileOpen ? "flex" : "hidden sm:flex")}>
        {/* Header */}
        <div className="h-11 px-3 border-b flex items-center gap-2">
          <Button variant="ghost" size="icon" className="h-7 w-7 sm:hidden" onClick={() => setMobileOpen(false)}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div className="flex-1 min-w-0">
            <div className="text-[13px] font-semibold tracking-tight truncate">Team Chat</div>
            <div className="text-[10.5px] text-muted-foreground truncate flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-status-studying" />
                {onlineCount} online
              </span>
              {chat.typing.length > 0 && (
                <span className="text-primary truncate">
                  · {chat.typing.map((t) => members.find((mm) => mm.user_id === t.user_id)?.name.split(" ")[0]).filter(Boolean).join(", ")} typing…
                </span>
              )}
            </div>
          </div>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setShowSearch((v) => !v)} title="Search messages">
            <Search className="w-3.5 h-3.5" />
          </Button>
        </div>

        {/* Search bar */}
        {showSearch && (
          <div className="px-3 py-2 border-b bg-muted/30">
            <Input
              placeholder="Search by sender, keyword, date, or attachment…"
              className="h-8 text-[12.5px]"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              autoFocus
            />
          </div>
        )}

        {/* Pinned */}
        {pinnedMessages.length > 0 && !showSearch && (
          <div className="px-3 py-2 border-b bg-muted/20">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
              <Pin className="w-2.5 h-2.5" /> Pinned
            </div>
            <div className="space-y-1">
              {pinnedMessages.map((m) => {
                const sender = members.find((mm) => mm.user_id === m.sender_id);
                return (
                  <div key={m.id} className="text-[11.5px] text-muted-foreground truncate">
                    <span className="text-foreground/80 font-medium">{sender?.name.split(" ")[0] ?? "?"}:</span>{" "}
                    {m.content || (m.attachments.length ? "📎 attachment" : "")}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Messages */}
        <div
          ref={scrollerRef}
          onScroll={onScroll}
          className="flex-1 overflow-y-auto px-2 sm:px-4 py-3 space-y-0.5"
        >
          {chat.loading && (
            <div className="flex items-center justify-center py-6 text-[12px] text-muted-foreground">
              <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" /> Loading messages…
            </div>
          )}
          {!chat.loading && chat.hasMore && (
            <div className="text-center text-[10.5px] text-muted-foreground py-1">Scroll up for older messages…</div>
          )}
          {!chat.loading && filteredMessages.length === 0 && (
            <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground gap-1">
              <MessageSquare className="w-6 h-6 opacity-40" />
              <div className="text-[13px]">No messages yet</div>
              <div className="text-[11.5px]">Say hi to start the conversation.</div>
            </div>
          )}
          {filteredMessages.map((m, i) => {
            const prev = filteredMessages[i - 1];
            const showDay = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString();
            const groupedWithPrev = prev
              && prev.sender_id === m.sender_id
              && !showDay
              && new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() < 5 * 60_000;
            return (
              <div key={m.id}>
                {showDay && (
                  <div className="flex items-center gap-2 my-3">
                    <div className="flex-1 h-px bg-border" />
                    <div className="text-[10.5px] uppercase tracking-wider text-muted-foreground">{dayLabel(m.created_at)}</div>
                    <div className="flex-1 h-px bg-border" />
                  </div>
                )}
                <MessageRow
                  message={m}
                  grouped={groupedWithPrev}
                  isMine={m.sender_id === user?.id}
                  onReply={() => { setReplyTo(m); setEditing(null); }}
                  onEdit={() => { setEditing(m); setReplyTo(null); }}
                  onDelete={() => setConfirmDelete(m)}
                />
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>

        {/* Read receipts hint */}
        {me && chat.messages.length > 0 && (() => {
          const lastMine = [...chat.messages].reverse().find((m) => m.sender_id === user?.id);
          if (!lastMine) return null;
          return (
            <div className="px-4 pb-1 text-[10px] text-muted-foreground text-right">
              {onlineCount > 1 ? "Seen" : "Delivered"} · {formatTime(lastMine.created_at)}
            </div>
          );
        })()}

        {/* Composer */}
        <Composer
          replyTo={replyTo}
          editing={editing}
          onCancelReply={() => setReplyTo(null)}
          onCancelEdit={() => setEditing(null)}
        />
      </section>
      )}

      <AlertDialog open={!!confirmDelete} onOpenChange={(o) => !o && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete message?</AlertDialogTitle>
            <AlertDialogDescription>This can't be undone. The message and its reactions will be removed for everyone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!confirmDelete) return;
                await chat.deleteMessage(confirmDelete.id);
                setConfirmDelete(null);
                toast.success("Message deleted");
              }}
              className="bg-destructive hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function MessageRow({
  message, grouped, isMine, onReply, onEdit, onDelete,
}: {
  message: ChatMessage;
  grouped: boolean;
  isMine: boolean;
  onReply: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { user } = useAuth();
  const { members } = useLiveSessions();
  const chat = useChat();
  const sender = members.find((m) => m.user_id === message.sender_id);
  const senderName = sender?.name ?? "Unknown";
  const color = colorForId(message.sender_id);
  const replyOf = message.reply_to ? chat.messages.find((m) => m.id === message.reply_to) : null;
  const replyOfSender = replyOf ? members.find((m) => m.user_id === replyOf.sender_id) : null;
  const grouped_ = grouped && !message.pinned;
  const reactions = chat.reactionsFor(message.id);
  const mentioned = user ? message.mentions.includes(user.id) : false;

  return (
    <div className={cn("group flex gap-2.5 py-1 px-1 rounded-md relative", mentioned && "bg-primary/5", "hover:bg-accent/25")}>
      <div className="w-8 shrink-0">
        {!grouped_ && (
          <Avatar className="w-8 h-8 border">
            {sender?.avatar_url && <AvatarImage src={sender.avatar_url} alt={senderName} />}
            <AvatarFallback className="text-[10px]" style={{ backgroundColor: color + "22", color }}>
              {initialsFromName(senderName)}
            </AvatarFallback>
          </Avatar>
        )}
      </div>
      <div className="flex-1 min-w-0">
        {!grouped_ && (
          <div className="flex items-baseline gap-2 mb-0.5">
            <span className="text-[12.5px] font-medium" style={{ color }}>{senderName}</span>
            <span className="text-[10.5px] text-muted-foreground">{formatTime(message.created_at)}</span>
            {message.pinned && <Pin className="w-2.5 h-2.5 text-muted-foreground" />}
          </div>
        )}
        {replyOf && (
          <div className="mb-1 pl-2 border-l-2 border-border/70 text-[11.5px] text-muted-foreground max-w-full">
            <div className="text-[10.5px] font-medium" style={{ color: colorForId(replyOf.sender_id) }}>
              {replyOfSender?.name ?? "Unknown"}
            </div>
            <div className="truncate">{replyOf.content || (replyOf.attachments.length ? "📎 attachment" : "")}</div>
          </div>
        )}
        {message.content && (
          <div className={cn("text-[13.5px] leading-relaxed whitespace-pre-wrap break-words", isMine && "text-foreground")}>
            {renderContent(message.content, members, user?.id ?? null)}
            {message.edited_at && <span className="text-[10px] text-muted-foreground ml-1">(edited)</span>}
          </div>
        )}
        {message.attachments.length > 0 && (
          <div className={cn("flex flex-wrap gap-2", message.content ? "mt-1.5" : "mt-0.5")}>
            {message.attachments.map((a, idx) => (
              <AttachmentView key={idx} attachment={a} />
            ))}
          </div>
        )}
        {reactions.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-1">
            {reactions.map((r) => {
              const mine = user && r.users.includes(user.id);
              return (
                <button
                  key={r.emoji}
                  onClick={() => chat.toggleReaction(message.id, r.emoji)}
                  className={cn(
                    "h-[22px] px-1.5 rounded-full text-[11.5px] border flex items-center gap-1 transition-colors",
                    mine ? "bg-primary/15 border-primary/40 text-primary" : "bg-muted/60 border-border hover:bg-muted",
                  )}
                >
                  <span>{r.emoji}</span>
                  <span className="tabular-nums">{r.users.length}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      <MessageActions message={message} isMine={isMine} onReply={onReply} onEdit={onEdit} onDelete={onDelete} />
    </div>
  );
}

function MessageActions({
  message, isMine, onReply, onEdit, onDelete,
}: {
  message: ChatMessage;
  isMine: boolean;
  onReply: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const chat = useChat();
  const [reactOpen, setReactOpen] = useState(false);
  return (
    <div className="absolute -top-3.5 right-2 opacity-0 group-hover:opacity-100 transition-opacity">
      <div className="hive-card bg-popover shadow-sm flex items-center px-0.5 py-0.5 gap-0.5">
        <Popover open={reactOpen} onOpenChange={setReactOpen}>
          <PopoverTrigger asChild>
            <button className="h-7 w-7 grid place-items-center rounded hover:bg-accent" title="React">
              <Smile className="w-3.5 h-3.5" />
            </button>
          </PopoverTrigger>
          <PopoverContent className="p-0 w-auto" align="end">
            <div className="p-1 flex items-center gap-0.5 border-b">
              {QUICK_REACTIONS.map((e) => (
                <button
                  key={e}
                  onClick={() => { chat.toggleReaction(message.id, e); setReactOpen(false); }}
                  className="h-7 w-7 grid place-items-center rounded hover:bg-accent text-[15px]"
                >
                  {e}
                </button>
              ))}
            </div>
            <EmojiPicker onPick={(emoji) => { chat.toggleReaction(message.id, emoji); setReactOpen(false); }} />
          </PopoverContent>
        </Popover>
        <button className="h-7 w-7 grid place-items-center rounded hover:bg-accent" onClick={onReply} title="Reply">
          <Reply className="w-3.5 h-3.5" />
        </button>
        <button className="h-7 w-7 grid place-items-center rounded hover:bg-accent" onClick={() => chat.togglePin(message.id)} title={message.pinned ? "Unpin" : "Pin"}>
          {message.pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="h-7 w-7 grid place-items-center rounded hover:bg-accent">
              <MoreHorizontal className="w-3.5 h-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => { navigator.clipboard.writeText(message.content); toast.success("Copied"); }}>
              <Copy className="w-3.5 h-3.5 mr-2" /> Copy text
            </DropdownMenuItem>
            {isMine && message.content && (
              <DropdownMenuItem onSelect={onEdit}>
                <Pencil className="w-3.5 h-3.5 mr-2" /> Edit
              </DropdownMenuItem>
            )}
            {isMine && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={onDelete} className="text-destructive">
                  <Trash2 className="w-3.5 h-3.5 mr-2" /> Delete
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

function AttachmentView({ attachment }: { attachment: ChatAttachment }) {
  const chat = useChat();
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void chat.signedUrl(attachment.path).then((u) => { if (alive) setUrl(u); });
    return () => { alive = false; };
  }, [attachment.path, chat]);

  const isImage = attachment.type.startsWith("image/");
  const isPdf = attachment.type === "application/pdf";

  if (isImage) {
    return (
      <a href={url ?? "#"} target="_blank" rel="noopener noreferrer" className="block rounded-md overflow-hidden border max-w-[280px] hover:opacity-95">
        {url ? (
          <img src={url} alt={attachment.name} className="max-h-[280px] w-auto object-cover" />
        ) : (
          <div className="w-[220px] h-[140px] bg-muted grid place-items-center text-muted-foreground">
            <ImageIcon className="w-5 h-5" />
          </div>
        )}
      </a>
    );
  }

  return (
    <a
      href={url ?? "#"}
      target="_blank"
      rel="noopener noreferrer"
      download={attachment.name}
      className="hive-card px-2.5 py-2 flex items-center gap-2 max-w-[280px] hover:border-primary/40 hover:bg-accent/40 transition-colors"
    >
      <div className={cn("w-8 h-8 rounded-md grid place-items-center shrink-0", isPdf ? "bg-red-500/15 text-red-500" : "bg-primary/10 text-primary")}>
        <FileText className="w-4 h-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[12.5px] font-medium truncate">{attachment.name}</div>
        <div className="text-[10.5px] text-muted-foreground">{formatBytes(attachment.size)}</div>
      </div>
      <Download className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
    </a>
  );
}

function formatBytes(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}

function Composer({
  replyTo, editing, onCancelReply, onCancelEdit,
}: {
  replyTo: ChatMessage | null;
  editing: ChatMessage | null;
  onCancelReply: () => void;
  onCancelEdit: () => void;
}) {
  const chat = useChat();
  const { members } = useLiveSessions();
  const [value, setValue] = useState("");
  const [uploading, setUploading] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachment[]>([]);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Pre-fill for edit mode
  useEffect(() => {
    if (editing) {
      setValue(editing.content);
      inputRef.current?.focus();
    }
  }, [editing]);

  // detect @ mention query at caret
  const detectMention = (text: string, caret: number) => {
    const uptoCaret = text.slice(0, caret);
    const m = /@(\w{0,30})$/.exec(uptoCaret);
    return m ? m[1].toLowerCase() : null;
  };

  const filteredMembers = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    return members
      .filter((m) => m.name.toLowerCase().includes(q))
      .slice(0, 6);
  }, [mentionQuery, members]);

  const handleChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    const v = e.target.value;
    setValue(v);
    const caret = e.target.selectionStart ?? v.length;
    setMentionQuery(detectMention(v, caret));
    setMentionIndex(0);
    chat.broadcastTyping();
  };

  const insertMention = (member: Member) => {
    const el = inputRef.current;
    if (!el) return;
    const caret = el.selectionStart ?? value.length;
    const before = value.slice(0, caret).replace(/@(\w{0,30})$/, `@${member.name.split(" ")[0]} `);
    const after = value.slice(caret);
    const next = before + after;
    setValue(next);
    setMentionQuery(null);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      const pos = before.length;
      inputRef.current?.setSelectionRange(pos, pos);
    });
  };

  const insertEmoji = (emoji: string) => {
    const el = inputRef.current;
    if (!el) { setValue((v) => v + emoji); return; }
    const caret = el.selectionStart ?? value.length;
    const next = value.slice(0, caret) + emoji + value.slice(caret);
    setValue(next);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      const pos = caret + emoji.length;
      inputRef.current?.setSelectionRange(pos, pos);
    });
  };

  const extractMentionIds = (text: string): string[] => {
    const ids = new Set<string>();
    const re = /@([A-Za-z][A-Za-z0-9._-]{1,30})/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const handle = m[1].toLowerCase();
      const found = members.find((mm) =>
        mm.name.split(" ")[0]?.toLowerCase() === handle ||
        mm.name.toLowerCase().replace(/\s+/g, "") === handle,
      );
      if (found) ids.add(found.user_id);
    }
    return [...ids];
  };

  const send = async () => {
    const text = value.trim();
    if (!text && pendingAttachments.length === 0) return;
    if (editing) {
      await chat.editMessage(editing.id, text);
      onCancelEdit();
    } else {
      await chat.send({
        content: text,
        reply_to: replyTo?.id ?? null,
        mentions: extractMentionIds(text),
        attachments: pendingAttachments,
      });
      onCancelReply();
    }
    setValue("");
    setPendingAttachments([]);
    setMentionQuery(null);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionQuery !== null && filteredMembers.length > 0) {
      if (e.key === "ArrowDown") { e.preventDefault(); setMentionIndex((i) => (i + 1) % filteredMembers.length); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); setMentionIndex((i) => (i - 1 + filteredMembers.length) % filteredMembers.length); return; }
      if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); insertMention(filteredMembers[mentionIndex]); return; }
      if (e.key === "Escape") { setMentionQuery(null); return; }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  };

  const onFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;
    setUploading(true);
    try {
      const uploaded: ChatAttachment[] = [];
      for (const f of files) {
        if (f.size > 25 * 1024 * 1024) {
          toast.error(`${f.name} exceeds 25 MB`);
          continue;
        }
        const att = await chat.uploadAttachment(f);
        uploaded.push(att);
      }
      setPendingAttachments((p) => [...p, ...uploaded]);
    } catch (err: any) {
      toast.error(err?.message ?? "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="border-t bg-background/95 px-2 sm:px-3 py-2">
      {replyTo && !editing && (
        <div className="mb-2 flex items-center gap-2 px-2 py-1.5 rounded-md bg-muted/50 border">
          <Reply className="w-3 h-3 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <div className="text-[11px] text-muted-foreground">
              Replying to <span className="font-medium text-foreground">{members.find((m) => m.user_id === replyTo.sender_id)?.name ?? "Unknown"}</span>
            </div>
            <div className="text-[11.5px] truncate">{replyTo.content || (replyTo.attachments.length ? "📎 attachment" : "")}</div>
          </div>
          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={onCancelReply}>
            <X className="w-3 h-3" />
          </Button>
        </div>
      )}
      {editing && (
        <div className="mb-2 flex items-center gap-2 px-2 py-1.5 rounded-md bg-muted/50 border">
          <Pencil className="w-3 h-3 text-muted-foreground" />
          <div className="min-w-0 flex-1 text-[11.5px]">Editing your message</div>
          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => { onCancelEdit(); setValue(""); }}>
            <X className="w-3 h-3" />
          </Button>
        </div>
      )}

      {pendingAttachments.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {pendingAttachments.map((a, i) => (
            <div key={i} className="flex items-center gap-1.5 px-2 py-1 rounded-md border bg-muted/40 text-[11px]">
              {a.type.startsWith("image/") ? <ImageIcon className="w-3 h-3" /> : <FileText className="w-3 h-3" />}
              <span className="max-w-[160px] truncate">{a.name}</span>
              <button
                onClick={() => setPendingAttachments((p) => p.filter((_, idx) => idx !== i))}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="relative">
        {mentionQuery !== null && filteredMembers.length > 0 && (
          <div className="absolute bottom-full left-0 mb-2 hive-card bg-popover w-[220px] p-1 shadow-md z-10">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground px-1.5 py-1">Mention</div>
            {filteredMembers.map((m, idx) => (
              <button
                key={m.user_id}
                onClick={() => insertMention(m)}
                onMouseEnter={() => setMentionIndex(idx)}
                className={cn(
                  "w-full flex items-center gap-2 px-1.5 py-1 rounded text-left",
                  idx === mentionIndex ? "bg-accent" : "hover:bg-accent/50",
                )}
              >
                <Avatar className="w-5 h-5 border">
                  {m.avatar_url && <AvatarImage src={m.avatar_url} alt={m.name} />}
                  <AvatarFallback className="text-[9px]" style={{ backgroundColor: m.color + "22", color: m.color }}>
                    {m.initials}
                  </AvatarFallback>
                </Avatar>
                <span className="text-[12px] truncate flex-1">{m.name}</span>
                {m.online && <span className="inline-block w-1.5 h-1.5 rounded-full bg-status-studying" />}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-end gap-1.5 rounded-lg border bg-muted/30 px-2 py-1.5">
          <input ref={fileRef} type="file" hidden multiple onChange={onFiles} />
          <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={() => fileRef.current?.click()} disabled={uploading} title="Attach">
            {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Paperclip className="w-3.5 h-3.5" />}
          </Button>
          <Popover open={emojiOpen} onOpenChange={setEmojiOpen}>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" title="Emoji">
                <Smile className="w-3.5 h-3.5" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="p-0 w-auto" align="start" side="top">
              <EmojiPicker onPick={(e) => { insertEmoji(e); setEmojiOpen(false); }} />
            </PopoverContent>
          </Popover>
          <textarea
            ref={inputRef}
            value={value}
            onChange={handleChange}
            onKeyDown={onKeyDown}
            rows={1}
            placeholder="Message the team… (@mention, Enter to send, Shift+Enter for newline)"
            className="flex-1 bg-transparent resize-none outline-none text-[13.5px] leading-relaxed max-h-32 py-1"
          />
          <Button
            size="icon"
            className="h-7 w-7 shrink-0"
            onClick={send}
            disabled={!value.trim() && pendingAttachments.length === 0}
            title={editing ? "Save" : "Send"}
          >
            {editing ? <Check className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
          </Button>
        </div>
      </div>
    </div>
  );
}
