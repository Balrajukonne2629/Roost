import { useEffect, useRef } from "react";
import { useRouterState, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { useChat } from "@/lib/chat";
import { useAuth } from "@/lib/auth";
import { useLiveSessions } from "@/lib/live-sessions";
import { notifyMention } from "@/lib/notifications";

export function ChatNotifier() {
  const { messages } = useChat();
  const { user } = useAuth();
  const { members } = useLiveSessions();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const seenRef = useRef<string | null>(null);
  const initedRef = useRef(false);

  useEffect(() => {
    if (!user || messages.length === 0) return;
    const last = messages[messages.length - 1];
    if (!initedRef.current) {
      initedRef.current = true;
      seenRef.current = last.id;
      return;
    }
    if (last.id === seenRef.current) return;
    seenRef.current = last.id;
    if (last.sender_id === user.id) return;

    const mentioned = last.mentions.includes(user.id);
    const onChat = pathname.startsWith("/chat");
    // Skip generic notifications when already in chat; still notify on mentions.
    if (onChat && !mentioned) return;

    const sender = members.find((m) => m.user_id === last.sender_id);
    const name = sender?.name ?? "Someone";
    const preview = last.content ? last.content.slice(0, 80) : "sent an attachment";
    if (mentioned) {
      // In-app toast for foreground; OS notification when tab hidden/blurred.
      toast(`${name} mentioned you`, {
        description: preview,
        className: "border-primary/60 bg-primary/5",
        icon: "@",
        duration: 6000,
        action: { label: "Open", onClick: () => navigate({ to: "/chat" }) },
      });
      notifyMention({
        senderName: name,
        preview,
        avatarUrl: sender?.avatar_url,
        tag: `mention-${last.id}`,
        onClick: () => navigate({ to: "/chat" }),
      });
    } else {
      toast(name, {
        description: preview,
        action: { label: "Open", onClick: () => navigate({ to: "/chat" }) },
      });
    }
  }, [messages, user, members, pathname, navigate]);

  return null;
}

