import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// Compact curated emoji set with keywords. Unicode-based, no deps.
const EMOJIS: { c: string; k: string; g: string }[] = [
  // Smileys
  { c: "😀", k: "grin happy smile", g: "Smileys" },
  { c: "😃", k: "smile joy", g: "Smileys" },
  { c: "😄", k: "smile happy", g: "Smileys" },
  { c: "😁", k: "grin beam", g: "Smileys" },
  { c: "😂", k: "joy laugh tears lol", g: "Smileys" },
  { c: "🤣", k: "rofl laugh floor", g: "Smileys" },
  { c: "😊", k: "blush smile", g: "Smileys" },
  { c: "🙂", k: "slight smile", g: "Smileys" },
  { c: "😉", k: "wink", g: "Smileys" },
  { c: "😍", k: "heart eyes love", g: "Smileys" },
  { c: "🥰", k: "hearts love", g: "Smileys" },
  { c: "😘", k: "kiss", g: "Smileys" },
  { c: "😎", k: "cool sunglasses", g: "Smileys" },
  { c: "🤩", k: "star eyes wow", g: "Smileys" },
  { c: "🤔", k: "think thinking", g: "Smileys" },
  { c: "🙃", k: "upside", g: "Smileys" },
  { c: "😅", k: "sweat smile", g: "Smileys" },
  { c: "😴", k: "sleep", g: "Smileys" },
  { c: "🤒", k: "sick", g: "Smileys" },
  { c: "😭", k: "cry tears sad", g: "Smileys" },
  { c: "😢", k: "cry sad tear", g: "Smileys" },
  { c: "😡", k: "angry mad", g: "Smileys" },
  { c: "😱", k: "shock scream", g: "Smileys" },
  { c: "🤯", k: "mind blown", g: "Smileys" },
  { c: "😐", k: "neutral", g: "Smileys" },
  { c: "🙄", k: "eye roll", g: "Smileys" },
  { c: "🤗", k: "hug", g: "Smileys" },
  { c: "🥳", k: "party", g: "Smileys" },
  // Reactions
  { c: "👍", k: "thumbs up like", g: "Gestures" },
  { c: "👎", k: "thumbs down dislike", g: "Gestures" },
  { c: "👏", k: "clap applause", g: "Gestures" },
  { c: "🙌", k: "raised hands celebrate", g: "Gestures" },
  { c: "🙏", k: "pray thanks", g: "Gestures" },
  { c: "🤝", k: "handshake", g: "Gestures" },
  { c: "💪", k: "muscle strong", g: "Gestures" },
  { c: "👀", k: "eyes look", g: "Gestures" },
  { c: "🤞", k: "fingers crossed", g: "Gestures" },
  { c: "✌️", k: "peace victory", g: "Gestures" },
  { c: "🫡", k: "salute", g: "Gestures" },
  { c: "👌", k: "ok", g: "Gestures" },
  // Symbols/hearts
  { c: "❤️", k: "heart love red", g: "Symbols" },
  { c: "🧡", k: "heart orange", g: "Symbols" },
  { c: "💛", k: "heart yellow", g: "Symbols" },
  { c: "💚", k: "heart green", g: "Symbols" },
  { c: "💙", k: "heart blue", g: "Symbols" },
  { c: "💜", k: "heart purple", g: "Symbols" },
  { c: "🖤", k: "heart black", g: "Symbols" },
  { c: "🤍", k: "heart white", g: "Symbols" },
  { c: "💔", k: "broken heart", g: "Symbols" },
  { c: "💯", k: "hundred perfect", g: "Symbols" },
  { c: "🔥", k: "fire lit", g: "Symbols" },
  { c: "✨", k: "sparkles shiny", g: "Symbols" },
  { c: "⭐", k: "star", g: "Symbols" },
  { c: "🎉", k: "party celebrate tada", g: "Symbols" },
  { c: "🎊", k: "confetti party", g: "Symbols" },
  { c: "🚀", k: "rocket launch fast", g: "Symbols" },
  { c: "⚡", k: "zap lightning fast", g: "Symbols" },
  { c: "✅", k: "check done ok", g: "Symbols" },
  { c: "❌", k: "cross no wrong", g: "Symbols" },
  { c: "⚠️", k: "warning", g: "Symbols" },
  // Study
  { c: "📚", k: "books study", g: "Study" },
  { c: "📖", k: "book reading", g: "Study" },
  { c: "📝", k: "notes memo write", g: "Study" },
  { c: "✏️", k: "pencil write", g: "Study" },
  { c: "💻", k: "laptop code", g: "Study" },
  { c: "🖥️", k: "desktop computer", g: "Study" },
  { c: "⏰", k: "alarm clock time", g: "Study" },
  { c: "☕", k: "coffee break", g: "Study" },
  { c: "🧠", k: "brain think", g: "Study" },
  { c: "🎯", k: "target goal", g: "Study" },
  { c: "📊", k: "chart stats", g: "Study" },
  { c: "🏆", k: "trophy win", g: "Study" },
];

export function EmojiPicker({ onPick }: { onPick: (emoji: string) => void }) {
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    if (!query) return EMOJIS;
    return EMOJIS.filter((e) => e.k.includes(query) || e.c === query);
  }, [q]);
  const groups = useMemo(() => {
    const map: Record<string, typeof EMOJIS> = {};
    for (const e of filtered) (map[e.g] ??= []).push(e);
    return Object.entries(map);
  }, [filtered]);
  return (
    <div className="w-[300px] max-h-[340px] flex flex-col">
      <div className="p-2 border-b">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search emojis" className="h-7 text-[12px]" autoFocus />
      </div>
      <div className="flex-1 overflow-y-auto p-2 space-y-2">
        {groups.length === 0 && (
          <div className="text-[11.5px] text-muted-foreground text-center py-4">No matches</div>
        )}
        {groups.map(([g, items]) => (
          <div key={g}>
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1 px-0.5">{g}</div>
            <div className="grid grid-cols-8 gap-0.5">
              {items.map((e) => (
                <button
                  key={e.c}
                  onClick={() => onPick(e.c)}
                  className={cn("h-7 w-7 grid place-items-center rounded hover:bg-accent text-[16px] transition-colors")}
                  title={e.k}
                >
                  {e.c}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
