import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { askAssistant } from "@/lib/assistant.functions";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Sparkles, Send, Loader2, User } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/assistant")({
  head: () => ({
    meta: [
      { title: "AI Assistant · Roost" },
      { name: "description", content: "Ask questions, plan your week, or summarize your notes." },
      { property: "og:title", content: "AI Assistant · Roost" },
      { property: "og:description", content: "Ask questions, plan your week, or summarize your notes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AssistantPage,
});

interface Msg { role: "user" | "assistant"; content: string }

function AssistantPage() {
  const ask = useServerFn(askAssistant);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" }); }, [messages, busy]);

  const send = async () => {
    const text = input.trim();
    if (!text || busy) return;
    const next: Msg[] = [...messages, { role: "user", content: text }];
    setMessages(next);
    setInput("");
    setBusy(true);
    try {
      const res = await ask({ data: { messages: next } });
      setMessages((m) => [...m, { role: "assistant", content: res.content || "…" }]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to reach assistant");
    } finally {
      setBusy(false);
    }
  };

  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); }
  };

  const suggestions = [
    "Draft a 4-week GATE revision plan for OS and DBMS",
    "Explain B+ trees vs B-trees with a small example",
    "Summarize best practices for HR interviews for CS placements",
    "Give me a 90-minute deep work agenda for ML fundamentals",
  ];

  return (
    <div className="flex flex-col h-[calc(100vh-3rem)]">
      <div className="px-4 lg:px-6 py-3 border-b">
        <div className="text-[11px] uppercase tracking-wider text-muted-foreground">AI</div>
        <h1 className="text-lg font-semibold tracking-tight mt-0.5 flex items-center gap-2"><Sparkles className="w-4 h-4 text-primary" /> Assistant</h1>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 lg:px-6 py-4">
        <div className="max-w-[820px] mx-auto space-y-4">
          {messages.length === 0 && (
            <div className="space-y-3">
              <div className="text-[13px] text-muted-foreground">Ask anything about your studies, plan a session, or draft notes.</div>
              <div className="grid sm:grid-cols-2 gap-2">
                {suggestions.map((s) => (
                  <button key={s} onClick={() => setInput(s)} className="hive-card p-3 text-left text-[12.5px] hover:bg-muted/60 transition-colors">{s}</button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} className="flex gap-2.5">
              <div className="w-6 h-6 rounded-md border grid place-items-center shrink-0 mt-0.5">
                {m.role === "user" ? <User className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5 text-primary" />}
              </div>
              <div className="hive-card p-3 text-[13px] whitespace-pre-wrap flex-1 min-w-0">{m.content}</div>
            </div>
          ))}
          {busy && (
            <div className="flex gap-2.5">
              <div className="w-6 h-6 rounded-md border grid place-items-center shrink-0 mt-0.5"><Sparkles className="w-3.5 h-3.5 text-primary" /></div>
              <div className="hive-card p-3 text-[13px] text-muted-foreground flex items-center gap-2"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Thinking…</div>
            </div>
          )}
        </div>
      </div>

      <div className="border-t p-3 lg:p-4">
        <div className="max-w-[820px] mx-auto flex gap-2 items-end">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKey}
            placeholder="Ask the assistant… (Enter to send, Shift+Enter for newline)"
            className="min-h-[44px] max-h-40 text-[13px] resize-none"
          />
          <Button onClick={send} disabled={busy || !input.trim()} size="sm" className="h-9 gap-1.5">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            Send
          </Button>
        </div>
      </div>
    </div>
  );
}
