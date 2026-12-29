import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useTeamSearch } from "@/hooks/use-search";

export function TeamSearch({ teamId, onSelect }: { teamId?: string; onSelect?: () => void }) {
  const { results, searching, search, errorMessage } = useTeamSearch(teamId);
  const [searchQ, setSearchQ] = useState("");
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <Input
          type="search"
          aria-label="Search team"
          autoFocus={!!onSelect}
          value={searchQ}
          onChange={(e) => {
            setSearchQ(e.target.value);
            void search(e.target.value);
          }}
          placeholder="Search tasks, events, vault, chat, members…"
        />
      </div>
      {searching && <p className="text-xs text-muted-foreground">Searching…</p>}
      <div className="space-y-2">
        {!searching &&
          results.map((r) => (
            <Link
              key={`${r.entity_type}-${r.entity_id}`}
              onClick={onSelect}
              to={r.target_path as "/"}
              className="flex items-center justify-between rounded-xl border border-border bg-card p-3 text-sm hover:bg-accent"
            >
              <div className="min-w-0 wrap-anywhere">
                <div className="font-medium wrap-anywhere">{r.title}</div>
                <div className="text-xs text-muted-foreground">{r.subtitle}</div>
              </div>
              <Badge variant="outline">{r.entity_type}</Badge>
            </Link>
          ))}
      </div>

      {errorMessage && <p role="alert" className="text-sm text-destructive">{errorMessage}</p>}
      {!errorMessage && searchQ.trim() && !searching && !results.length && (
        <p role="status" className="text-sm text-muted-foreground">
          No matching items.
        </p>
      )}
    </div>
  );
}
