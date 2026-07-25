import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";

export interface ChatAttachment {
  path: string;
  name: string;
  size: number;
  type: string;
}

export interface ChatMessage {
  id: string;
  sender_id: string;
  content: string;
  attachments: ChatAttachment[];
  reply_to: string | null;
  mentions: string[];
  pinned: boolean;
  edited_at: string | null;
  created_at: string;
}

export interface ChatReaction {
  id: string;
  message_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

interface TypingUser { user_id: string; at: number }

interface ChatCtx {
  messages: ChatMessage[];
  reactions: ChatReaction[];
  reactionsFor: (messageId: string) => { emoji: string; users: string[] }[];
  loading: boolean;
  hasMore: boolean;
  loadOlder: () => Promise<void>;
  send: (payload: { content: string; reply_to?: string | null; mentions?: string[]; attachments?: ChatAttachment[] }) => Promise<void>;
  editMessage: (id: string, content: string) => Promise<void>;
  deleteMessage: (id: string) => Promise<void>;
  togglePin: (id: string) => Promise<void>;
  toggleReaction: (messageId: string, emoji: string) => Promise<void>;
  uploadAttachment: (file: File) => Promise<ChatAttachment>;
  signedUrl: (path: string) => Promise<string | null>;
  typing: TypingUser[];
  broadcastTyping: () => void;
  unread: number;
  markRead: () => Promise<void>;
}

const Ctx = createContext<ChatCtx | null>(null);
const PAGE = 40;

function normalizeMessage(row: any): ChatMessage {
  return {
    id: row.id,
    sender_id: row.sender_id,
    content: row.content ?? "",
    attachments: Array.isArray(row.attachments) ? row.attachments : [],
    reply_to: row.reply_to ?? null,
    mentions: Array.isArray(row.mentions) ? row.mentions : [],
    pinned: !!row.pinned,
    edited_at: row.edited_at ?? null,
    created_at: row.created_at,
  };
}

export function ChatProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [reactions, setReactions] = useState<ChatReaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(true);
  const [lastReadAt, setLastReadAt] = useState<string | null>(null);
  const [typing, setTyping] = useState<TypingUser[]>([]);
  const typingChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const signedCache = useRef<Map<string, { url: string; exp: number }>>(new Map());

  // Initial load
  useEffect(() => {
    if (!user) { setMessages([]); setReactions([]); setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    (async () => {
      const [msgs, rxs, reads] = await Promise.all([
        supabase.from("chat_messages").select("*").order("created_at", { ascending: false }).limit(PAGE),
        supabase.from("chat_reactions").select("*"),
        supabase.from("chat_reads").select("last_read_at").eq("user_id", user.id).maybeSingle(),
      ]);
      if (cancelled) return;
      const rows = ((msgs.data ?? []) as any[]).map(normalizeMessage).reverse();
      setMessages(rows);
      setReactions((rxs.data ?? []) as any as ChatReaction[]);
      setLastReadAt(reads.data?.last_read_at ?? null);
      setHasMore((msgs.data?.length ?? 0) >= PAGE);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [user]);

  // Realtime subscription
  useEffect(() => {
    if (!user) return;
    const ch = supabase
      .channel("hive-chat")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages" }, (p) => {
        setMessages((prev) => {
          const row = normalizeMessage(p.new);
          if (prev.some((m) => m.id === row.id)) return prev;
          return [...prev, row];
        });
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "chat_messages" }, (p) => {
        setMessages((prev) => prev.map((m) => (m.id === (p.new as any).id ? normalizeMessage(p.new) : m)));
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "chat_messages" }, (p) => {
        setMessages((prev) => prev.filter((m) => m.id !== (p.old as any).id));
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_reactions" }, (p) => {
        setReactions((prev) => (prev.some((r) => r.id === (p.new as any).id) ? prev : [...prev, p.new as any]));
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "chat_reactions" }, (p) => {
        setReactions((prev) => prev.filter((r) => r.id !== (p.old as any).id));
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user]);

  // Typing broadcast channel
  useEffect(() => {
    if (!user) return;
    const ch = supabase.channel("hive-chat-typing", { config: { broadcast: { self: false } } });
    ch.on("broadcast", { event: "typing" }, ({ payload }) => {
      const uid = payload?.user_id as string;
      if (!uid || uid === user.id) return;
      setTyping((prev) => {
        const next = prev.filter((t) => t.user_id !== uid);
        return [...next, { user_id: uid, at: Date.now() }];
      });
    });
    ch.subscribe();
    typingChannelRef.current = ch;
    const timer = setInterval(() => {
      setTyping((prev) => prev.filter((t) => Date.now() - t.at < 3500));
    }, 1000);
    return () => { clearInterval(timer); supabase.removeChannel(ch); typingChannelRef.current = null; };
  }, [user]);

  const broadcastTyping = useCallback(() => {
    const ch = typingChannelRef.current;
    if (!ch || !user) return;
    void ch.send({ type: "broadcast", event: "typing", payload: { user_id: user.id } });
  }, [user]);

  const loadOlder = useCallback(async () => {
    if (!hasMore || messages.length === 0) return;
    const oldest = messages[0].created_at;
    const { data } = await supabase
      .from("chat_messages").select("*")
      .lt("created_at", oldest).order("created_at", { ascending: false }).limit(PAGE);
    const rows = ((data ?? []) as any[]).map(normalizeMessage).reverse();
    setMessages((prev) => [...rows, ...prev]);
    setHasMore((data?.length ?? 0) >= PAGE);
  }, [messages, hasMore]);

  const send = useCallback<ChatCtx["send"]>(async ({ content, reply_to, mentions, attachments }) => {
    if (!user) return;
    const trimmed = content.trim();
    if (!trimmed && !(attachments && attachments.length)) return;
    const { error } = await supabase.from("chat_messages").insert({
      sender_id: user.id,
      content: trimmed,
      reply_to: reply_to ?? null,
      mentions: mentions ?? [],
      attachments: (attachments ?? []) as unknown as any,
    });
    if (error) toast.error(error.message);
  }, [user]);

  const editMessage = useCallback(async (id: string, content: string) => {
    const { error } = await supabase.from("chat_messages").update({ content: content.trim(), edited_at: new Date().toISOString() }).eq("id", id);
    if (error) toast.error(error.message);
  }, []);

  const deleteMessage = useCallback(async (id: string) => {
    const { error } = await supabase.from("chat_messages").delete().eq("id", id);
    if (error) toast.error(error.message);
  }, []);

  const togglePin = useCallback(async (id: string) => {
    const { error } = await supabase.rpc("toggle_chat_pin", { _message_id: id });
    if (error) toast.error(error.message);
  }, []);

  const toggleReaction = useCallback(async (messageId: string, emoji: string) => {
    if (!user) return;
    const existing = reactions.find((r) => r.message_id === messageId && r.user_id === user.id && r.emoji === emoji);
    if (existing) {
      await supabase.from("chat_reactions").delete().eq("id", existing.id);
    } else {
      await supabase.from("chat_reactions").insert({ message_id: messageId, user_id: user.id, emoji });
    }
  }, [reactions, user]);

  const uploadAttachment = useCallback<ChatCtx["uploadAttachment"]>(async (file) => {
    if (!user) throw new Error("Not signed in");
    const safe = file.name.replace(/[^A-Za-z0-9._-]+/g, "_");
    const path = `${user.id}/${Date.now()}-${safe}`;
    const { error } = await supabase.storage.from("chat").upload(path, file, { contentType: file.type || "application/octet-stream" });
    if (error) throw error;
    return { path, name: file.name, size: file.size, type: file.type || "application/octet-stream" };
  }, [user]);

  const signedUrl = useCallback(async (path: string) => {
    const now = Date.now();
    const cached = signedCache.current.get(path);
    if (cached && cached.exp > now + 30_000) return cached.url;
    const { data, error } = await supabase.storage.from("chat").createSignedUrl(path, 3600);
    if (error || !data) return null;
    signedCache.current.set(path, { url: data.signedUrl, exp: now + 3_500_000 });
    return data.signedUrl;
  }, []);

  const reactionsFor = useCallback((messageId: string) => {
    const grouped: Record<string, string[]> = {};
    for (const r of reactions) {
      if (r.message_id !== messageId) continue;
      (grouped[r.emoji] ??= []).push(r.user_id);
    }
    return Object.entries(grouped).map(([emoji, users]) => ({ emoji, users }));
  }, [reactions]);

  const markRead = useCallback(async () => {
    if (!user) return;
    const iso = new Date().toISOString();
    setLastReadAt(iso);
    await supabase.from("chat_reads").upsert({ user_id: user.id, last_read_at: iso, updated_at: iso });
  }, [user]);

  const unread = useMemo(() => {
    if (!user) return 0;
    const cutoff = lastReadAt ? new Date(lastReadAt).getTime() : 0;
    return messages.filter((m) => m.sender_id !== user.id && new Date(m.created_at).getTime() > cutoff).length;
  }, [messages, lastReadAt, user]);

  const value: ChatCtx = {
    messages, reactions, reactionsFor, loading, hasMore, loadOlder,
    send, editMessage, deleteMessage, togglePin, toggleReaction,
    uploadAttachment, signedUrl, typing, broadcastTyping, unread, markRead,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

const FALLBACK: ChatCtx = {
  messages: [], reactions: [], reactionsFor: () => [], loading: false, hasMore: false,
  loadOlder: async () => {}, send: async () => {}, editMessage: async () => {},
  deleteMessage: async () => {}, togglePin: async () => {}, toggleReaction: async () => {},
  uploadAttachment: async () => ({ path: "", name: "", size: 0, type: "" }),
  signedUrl: async () => null, typing: [], broadcastTyping: () => {}, unread: 0, markRead: async () => {},
};

export function useChat(): ChatCtx {
  const c = useContext(Ctx);
  if (!c) {
    if (import.meta.env.DEV) console.warn("useChat outside provider — fallback");
    return FALLBACK;
  }
  return c;
}
