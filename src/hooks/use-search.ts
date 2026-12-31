import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore } from "react";
import { getSupabase } from "@/lib/supabase";

export const searchGroups = [
  { type: "task", title: "Tasks", to: "/tasks" },
  { type: "event", title: "Calendar events", to: "/calendar" },
  { type: "vault", title: "Vault resources", to: "/vault" },
] as const;

function subscribe(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export function useTeamSearch(teamId: string | undefined, userId: string, query: string) {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine);
  const [term, setTerm] = useState("");
  useEffect(() => {
    const timeout = setTimeout(() => setTerm(query), 200);
    return () => clearTimeout(timeout);
  }, [query]);

  const enabled = Boolean(teamId && query && online);
  const search = useQuery({
    queryKey: ["search", teamId, userId, term],
    enabled: enabled && query === term,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const { data, error } = await getSupabase()
        .rpc("search_team_items", { p_team_id: teamId!, p_query: term })
        .in("entity_type", searchGroups.map(group => group.type))
        .abortSignal(signal);
      if (error) throw error;
      return data ?? [];
    },
  });
  const searching = enabled && (term !== query || search.isFetching || search.isPending);
  return {
    online,
    searching,
    results: enabled && !searching && !search.isError ? search.data ?? [] : [],
    error: enabled && !searching && search.isError,
    retry: search.refetch,
  };
}
