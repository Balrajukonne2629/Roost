import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

import {
  cleanActivityDisplayName,
  normalizeActivityKey,
} from "@/lib/activity-normalization";

interface Activity {
  id: string;
  name: string;
  last_used_at: string;
}

interface Props {
  open: boolean;
  onSelect: (activity: Activity) => void;
  onCancel: () => void;
}

const DEFAULTS = ["DSA", "DBMS", "React", "Hive Academic", "Reading", "Gate", "Interview Prep"];

export function ActivityPickerDialog({ open, onSelect, onCancel }: Props) {
  const { user } = useAuth();
  const [activities, setActivities] = useState<Activity[]>([]);
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Fetch user's activities sorted by recency
  useEffect(() => {
    if (!open || !user) return;
    setSearch("");
    supabase
      .from("study_activities")
      .select("id, name, last_used_at")
      .eq("user_id", user.id)
      .order("last_used_at", { ascending: false })
      .limit(20)
      .then(({ data }) => setActivities((data as Activity[]) ?? []));
  }, [open, user]);

  // Auto-focus search after open
  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  const queryKey = normalizeActivityKey(search);
  const cleanQuery = cleanActivityDisplayName(search);

  const filtered = queryKey
    ? activities.filter((a) => normalizeActivityKey(a.name).includes(queryKey))
    : activities;

  // Suggestions: show defaults that aren't in the user's activities yet
  const activityKeys = new Set(activities.map((a) => normalizeActivityKey(a.name)));
  const suggestions = DEFAULTS.filter((d) => !activityKeys.has(normalizeActivityKey(d)));

  const exactMatch = activities.find(
    (a) => normalizeActivityKey(a.name) === queryKey
  );
  const canCreate = cleanQuery.length > 0 && !exactMatch;

  const handleSelect = async (activity: Activity) => {
    onSelect(activity);
  };

  const handleCreate = async () => {
    if (!user || !cleanQuery) return;
    setCreating(true);
    // Upsert using cleaned display name
    const { data, error } = await supabase
      .from("study_activities")
      .upsert(
        { user_id: user.id, name: cleanQuery, last_used_at: new Date().toISOString() },
        { onConflict: "user_id,name" }
      )
      .select("id, name, last_used_at")
      .single();
    setCreating(false);
    if (!error && data) {
      onSelect(data as Activity);
    }
  };

  const handleSuggestionClick = async (name: string) => {
    if (!user) return;
    const cleanName = cleanActivityDisplayName(name);
    const existing = activities.find((a) => normalizeActivityKey(a.name) === normalizeActivityKey(cleanName));
    if (existing) {
      onSelect(existing);
      return;
    }
    const { data, error } = await supabase
      .from("study_activities")
      .upsert(
        { user_id: user.id, name: cleanName, last_used_at: new Date().toISOString() },
        { onConflict: "user_id,name" }
      )
      .select("id, name, last_used_at")
      .single();
    if (!error && data) onSelect(data as Activity);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      if (exactMatch) handleSelect(exactMatch);
      else if (canCreate) handleCreate();
    }
    if (e.key === "Escape") onCancel();
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onCancel(); }}>
      <DialogContent className="max-w-sm p-0 gap-0">
        <DialogHeader className="px-4 pt-4 pb-2">
          <DialogTitle className="text-[14px] font-semibold">What are you working on?</DialogTitle>
        </DialogHeader>

        <div className="px-4 pb-2">
          <Input
            ref={inputRef}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search or create activity…"
            className="h-9 text-[13px]"
          />
        </div>

        <div className="max-h-64 overflow-y-auto px-2 pb-2">
          {/* Existing / recent activities */}
          {filtered.length > 0 && (
            <div>
              {!cleanQuery && (
                <div className="text-[10.5px] uppercase tracking-wider text-muted-foreground px-2 py-1.5">
                  Recent
                </div>
              )}
              {filtered.map((a) => (
                <button
                  key={a.id}
                  onClick={() => handleSelect(a)}
                  className={cn(
                    "w-full text-left px-2.5 py-1.5 rounded-md text-[13px] transition-colors",
                    "hover:bg-muted"
                  )}
                >
                  {a.name}
                </button>
              ))}
            </div>
          )}

          {/* Suggestions (default list) — only shown when not searching */}
          {!cleanQuery && suggestions.length > 0 && (
            <div className="mt-1">
              <div className="text-[10.5px] uppercase tracking-wider text-muted-foreground px-2 py-1.5">
                Suggestions
              </div>
              <div className="flex flex-wrap gap-1.5 px-2 pb-1">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    onClick={() => handleSuggestionClick(s)}
                    className="text-[11.5px] px-2 py-1 rounded-md border bg-muted/40 hover:bg-muted transition-colors"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Create new */}
          {canCreate && (
            <div className="px-2 pt-1">
              <Button
                size="sm"
                variant="ghost"
                onClick={handleCreate}
                disabled={creating}
                className="w-full justify-start gap-2 text-[13px] h-8"
              >
                <Plus className="w-3.5 h-3.5" />
                Create "{cleanQuery}"
              </Button>
            </div>
          )}

          {/* Empty state */}
          {filtered.length === 0 && !canCreate && (
            <div className="text-[12px] text-muted-foreground text-center py-4">
              No activities found.
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
