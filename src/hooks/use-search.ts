import { useRef, useState } from "react";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";

export interface SearchHit {
  entity_type: string;
  entity_id: string;
  title: string;
  subtitle: string;
  target_path: string;
  rank: number;
}

export function useTeamSearch(teamId: string | undefined) {
  const [results, setResults] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const reqSeqRef = useRef(0);

  async function search(query: string) {
    setErrorMessage("");
    const seq = ++reqSeqRef.current;
    if (!isSupabaseConfigured() || !teamId || !query.trim()) {
      setResults([]);
      setSearching(false);
      return;
    }
    setResults([]);
    setSearching(true);
    try {
      const { data, error } = await getSupabase().rpc("search_team_items", {
        p_team_id: teamId,
        p_query: query.trim(),
      });
      if (seq !== reqSeqRef.current) return; // Cancel stale result (R-SEARCH-04)
      if (error) throw error;
      setResults(data ?? []);
    } catch {
      if (seq === reqSeqRef.current) setErrorMessage("Search unavailable. Please try again.");
    } finally {
      if (seq === reqSeqRef.current) setSearching(false);
    }
  }

  return { results, searching, search, errorMessage };
}
