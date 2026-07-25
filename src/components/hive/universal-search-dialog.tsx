/**
 * Universal Search Dialog Component.
 *
 * Provides Ctrl+K / Cmd+K search dialog across all Roost entities
 * with recent searches, debouncing, ranking, and offline indicators.
 */

import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useUniversalSearch, type SearchResultItem, type SearchEntityType } from "@/lib/services/universal-search.service";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Search, CheckSquare, Calendar, Timer, BookOpen, Bell, User, Activity,
  Megaphone, FolderKanban, Clock, Trash2, WifiOff, ArrowRight, Loader2
} from "lucide-react";
import { cn } from "@/lib/utils";

function getEntityIcon(type: SearchEntityType) {
  switch (type) {
    case "task": return CheckSquare;
    case "calendar_event": return Calendar;
    case "study_session": return Timer;
    case "vault_resource": return BookOpen;
    case "notification": return Bell;
    case "member": return User;
    case "activity": return Activity;
    case "announcement": return Megaphone;
    case "project": return FolderKanban;
    default: return Search;
  }
}

function formatTimeAgo(iso?: string): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);

    if (diffSec < 60) return "Just now";
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

export function UniversalSearchDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const {
    query,
    setQuery,
    results,
    loading,
    isOnline,
    recentSearches,
    commitSearch,
    clearHistory,
  } = useUniversalSearch();

  // Listen for Ctrl+K / Cmd+K globally
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onOpenChange]);

  const handleSelect = (item: SearchResultItem) => {
    commitSearch(query || item.title);
    onOpenChange(false);
    navigate({ to: item.url as any });
  };

  const handleRecentClick = (q: string) => {
    setQuery(q);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[620px] p-0 overflow-hidden gap-0">
        {/* Header Search Input */}
        <div className="p-3 border-b flex items-center gap-2.5 bg-background sticky top-0 z-10">
          <Search className="w-4 h-4 text-muted-foreground shrink-0 ml-1" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type to search tasks, events, resources, members, notifications..."
            className="border-0 shadow-none focus-visible:ring-0 h-9 text-[13.5px] px-1"
            autoFocus
          />

          {loading && <Loader2 className="w-4 h-4 text-muted-foreground animate-spin shrink-0" />}

          {!isOnline && (
            <Badge variant="secondary" className="gap-1 text-[10px] bg-amber-500/10 text-amber-600 border-amber-500/20 shrink-0">
              <WifiOff className="w-3 h-3" /> Offline Search
            </Badge>
          )}
        </div>

        {/* Results Container */}
        <div className="max-h-[380px] overflow-y-auto p-2 space-y-1">
          {query.trim() === "" ? (
            /* Recent Searches State */
            recentSearches.length === 0 ? (
              <div className="py-10 text-center text-[12.5px] text-muted-foreground space-y-1">
                <Search className="w-6 h-6 mx-auto opacity-30 mb-1" />
                <p className="font-medium text-foreground/80">Universal Search</p>
                <p className="text-[11.5px] text-muted-foreground">Search tasks, study sessions, vault notes, team members, and events.</p>
              </div>
            ) : (
              <div className="space-y-2 py-1 px-1">
                <div className="flex items-center justify-between px-2 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <span className="flex items-center gap-1.5 font-medium">
                    <Clock className="w-3 h-3" /> Recent Searches
                  </span>
                  <button
                    onClick={clearHistory}
                    className="hover:text-foreground text-[10.5px] flex items-center gap-1 transition-colors"
                  >
                    <Trash2 className="w-3 h-3" /> Clear History
                  </button>
                </div>

                <div className="space-y-0.5">
                  {recentSearches.map((q, idx) => (
                    <button
                      key={idx}
                      onClick={() => handleRecentClick(q)}
                      className="w-full text-left px-2.5 py-1.5 rounded-md hover:bg-muted text-[12.5px] flex items-center justify-between text-muted-foreground hover:text-foreground transition-colors group"
                    >
                      <span className="truncate">{q}</span>
                      <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity" />
                    </button>
                  ))}
                </div>
              </div>
            )
          ) : loading && results.length === 0 ? (
            /* Loading State */
            <div className="py-10 text-center text-[12.5px] text-muted-foreground">
              <Loader2 className="w-5 h-5 mx-auto animate-spin opacity-50 mb-1" />
              Searching workspace items...
            </div>
          ) : results.length === 0 ? (
            /* No Results State */
            <div className="py-10 text-center text-[12.5px] text-muted-foreground">
              <Search className="w-5 h-5 mx-auto opacity-30 mb-1" />
              No results found for "<span className="text-foreground">{query}</span>"
            </div>
          ) : (
            /* Results List */
            results.map((item) => {
              const Icon = getEntityIcon(item.entityType);

              return (
                <button
                  key={item.id}
                  onClick={() => handleSelect(item)}
                  className="w-full text-left p-2.5 rounded-md hover:bg-muted/80 flex items-start gap-3 transition-colors group border border-transparent hover:border-border/50"
                >
                  <div className={cn("w-7 h-7 rounded-md flex items-center justify-center shrink-0 border mt-0.5", item.badgeClass)}>
                    <Icon className="w-3.5 h-3.5" />
                  </div>

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-medium text-foreground group-hover:text-primary transition-colors truncate">
                        {item.title}
                      </span>
                      <Badge variant="secondary" className={cn("text-[9.5px] px-1.5 py-0 font-normal shrink-0", item.badgeClass)}>
                        {item.badgeLabel}
                      </Badge>
                    </div>

                    <p className="text-[12px] text-muted-foreground truncate leading-tight">
                      {item.subtitle}
                    </p>

                    {item.updatedAt && (
                      <span className="text-[10.5px] text-muted-foreground/70 block">
                        Updated {formatTimeAgo(item.updatedAt)}
                      </span>
                    )}
                  </div>

                  <ArrowRight className="w-4 h-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity self-center shrink-0" />
                </button>
              );
            })
          )}
        </div>

        {/* Footer Shortcut Helper */}
        <div className="p-2 border-t bg-muted/30 text-[11px] text-muted-foreground flex items-center justify-between px-3">
          <span>Tip: Press <kbd className="px-1.5 py-0.5 rounded bg-muted border font-mono text-[10px]">Ctrl</kbd> + <kbd className="px-1.5 py-0.5 rounded bg-muted border font-mono text-[10px]">K</kbd> anywhere</span>
          <span>{results.length} results</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
