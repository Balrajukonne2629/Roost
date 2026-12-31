import type { FileRoutesByTo } from "@/routeTree.gen";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { searchGroups, useTeamSearch } from "@/hooks/use-search";
import { useVault } from "@/hooks/use-vault";
import { getSupabase } from "@/lib/supabase";

type Page = { label: string; to: keyof FileRoutesByTo };
type Match = { group: typeof searchGroups[number]; id: string };
type Props = {
  teamId?: string;
  userId: string;
  pages: readonly Page[];
  onSelect: () => void;
};

const row = "flex min-h-12 w-full items-center justify-between gap-3 rounded-lg px-2 text-left text-sm hover:bg-accent";

export function TeamSearch({ teamId, userId, pages, onSelect }: Props) {
  const [input, setInput] = useState("");
  const [selected, setSelected] = useState<Match>();
  const query = input.trim();
  const { results, searching, online, error, retry } = useTeamSearch(teamId, userId, query);
  const words = query.toLowerCase().split(/\s+/);
  const matches = pages.filter(page => words.every(word =>
    (page.label + " " + page.to).toLowerCase().includes(word)
  ));

  if (selected && teamId && online) {
    return (
      <div className="space-y-3">
        <Button variant="outline" onClick={() => setSelected(undefined)}>Back to results</Button>
        <ItemDetail match={selected} teamId={teamId} userId={userId} onSelect={onSelect} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Input
        type="search"
        aria-label="Search"
        autoFocus
        value={input}
        onChange={e => { setInput(e.target.value); setSelected(undefined); }}
        placeholder="Tasks, events, Vault and pages"
      />
      {!online ? (
        <p role="status">Offline. Reconnect to search team items.</p>
      ) : searching ? (
        <p role="status">Searching…</p>
      ) : error ? (
        <div role="alert" className="space-y-2">
          <p>Search unavailable. Please try again.</p>
          <Button variant="outline" onClick={() => void retry()}>Retry</Button>
        </div>
      ) : query && !results.length && !matches.length ? (
        <p role="status">No matching items.</p>
      ) : null}
      {searchGroups.map(group => {
        const hits = results.filter(hit => hit.entity_type === group.type);
        if (!hits.length) return null;
        return (
          <section key={group.type}>
            <h3 className="font-semibold">{group.title}</h3>
            {hits.map(hit => (
              <button key={hit.entity_id} className={row}
                onClick={() => setSelected({ group, id: hit.entity_id })}>
                <span className="min-w-0 wrap-anywhere">
                  {hit.title}
                  <span className="block text-xs text-muted-foreground">{hit.subtitle}</span>
                </span>
                <ChevronRight className="size-4 shrink-0" />
              </button>
            ))}
          </section>
        );
      })}
      {matches.length > 0 && (
        <section>
          <h3 className="font-semibold">Pages</h3>
          {matches.map(page => (
            <Link key={page.to} to={page.to} className={row} onClick={onSelect}>
              {page.label}
              <ChevronRight className="size-4" />
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}

// Resolve the exact item even if it is outside a list page or the current calendar window.
function ItemDetail({ match: { group, id }, teamId, userId, onSelect }:
  Omit<Props, "pages" | "teamId"> & { teamId: string; match: Match }) {
  const { openItem } = useVault(group.type === "vault" ? teamId : undefined, userId);
  const item = useQuery({
    queryKey: ["search-item", teamId, userId, group.type, id],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const db = getSupabase();
      const { data, error } = group.type === "task"
        ? await db.from("tasks").select("title, status, priority, notes")
            .eq("team_id", teamId).eq("id", id).abortSignal(signal).single()
        : group.type === "event"
          ? await db.from("calendar_events").select("title, starts_at, location")
              .eq("team_id", teamId).eq("id", id).abortSignal(signal).single()
          : await db.from("vault_items").select("title, folder, url, storage_path")
              .eq("team_id", teamId).eq("id", id).abortSignal(signal).single();
      if (error) throw error;
      return data;
    },
  });
  if (item.isPending) return <p role="status">Loading…</p>;
  if (item.isError) return <p role="alert">Item unavailable.</p>;
  const result = item.data;
  return (
    <article className="space-y-3 wrap-anywhere">
      <h3 className="text-lg font-semibold">{result.title}</h3>
      {"status" in result ? (
        <><p>{result.status} · {result.priority} priority</p><p>{result.notes}</p></>
      ) : "starts_at" in result ? (
        <><p>{new Date(result.starts_at).toLocaleString()}</p><p>{result.location}</p></>
      ) : (
        <>
          <p>{result.folder}</p>
          {(result.url || result.storage_path) && (
            <Button onClick={() => void openItem(result).catch(e => toast.error(e.message))}>Open resource</Button>
          )}
        </>
      )}
      <Link className={row} to={group.to} onClick={onSelect}>
        Go to {group.title}<ChevronRight className="size-4" />
      </Link>
    </article>
  );
}
