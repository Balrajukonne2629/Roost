import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { flattenPages, getNextCursor } from "@/lib/pagination";
import { openSafeExternalUrl, parseSafeHttpUrl } from "@/lib/safe-url";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";

const VAULT_PAGE_SIZE = 30;

export function useVault(teamId: string | undefined, userId: string | undefined) {
  const qc = useQueryClient();
  const enabled = isSupabaseConfigured() && Boolean(teamId) && Boolean(userId);

  const query = useInfiniteQuery({
    queryKey: ["vault-items", teamId],
    enabled,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      let q = getSupabase()
        .from("vault_items")
        .select("*")
        .eq("team_id", teamId!)
        .order("created_at", { ascending: false })
        .limit(VAULT_PAGE_SIZE);
      if (pageParam) q = q.lt("created_at", pageParam);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
    getNextPageParam: (lastPage) => getNextCursor(lastPage, VAULT_PAGE_SIZE, (r) => r.created_at),
  });

  const createItem = useMutation({
    mutationFn: async (input: {
      kind: "note" | "link" | "file";
      title: string;
      url?: string;
      folder?: string;
      file?: File;
    }) => {
      if (!teamId || !userId) throw new Error("Team and user required");
      let storagePath: string | null = null;
      let safeUrl: string | null = null;

      if (input.kind === "link" || input.url?.trim()) {
        safeUrl = parseSafeHttpUrl(input.url ?? "");
        if (!safeUrl) {
          throw new Error("URL must start with http:// or https://");
        }
      }

      if (input.kind === "file" && input.file) {
        storagePath = `${teamId}/${userId}/${Date.now()}-${input.file.name}`;
        const { error: upErr } = await getSupabase()
          .storage.from("roost-vault")
          .upload(storagePath, input.file);
        if (upErr) throw upErr;
      }

      const { data, error } = await getSupabase()
        .from("vault_items")
        .insert({
          team_id: teamId,
          uploader_id: userId,
          kind: input.kind,
          title: input.title.trim(),
          url: safeUrl,
          storage_path: storagePath,
          folder: input.folder?.trim() || "General",
        })
        .select("*");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Vault insert affected 0 rows");
      return data[0];
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["vault-items", teamId] }),
  });

  async function openItem(item: { url: string | null; storage_path: string | null }) {
    if (item.url) {
      if (!openSafeExternalUrl(item.url)) {
        throw new Error("Blocked unsafe URL (only http:// and https:// are allowed)");
      }
      return;
    }
    if (item.storage_path) {
      const { data, error } = await getSupabase()
        .storage.from("roost-vault")
        .createSignedUrl(item.storage_path, 300);
      if (error) throw error;
      if (!openSafeExternalUrl(data.signedUrl)) {
        throw new Error("Blocked unsafe signed URL");
      }
    }
  }

  const deleteItem = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await getSupabase()
        .from("vault_items")
        .delete()
        .eq("id", id)
        .select("id");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Vault delete affected 0 rows");
      return data[0];
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["vault-items", teamId] }),
  });

  return {
    items: flattenPages(query.data?.pages),
    isLoading: query.isLoading,
    isError: query.isError,
    retry: query.isFetchNextPageError ? query.fetchNextPage : query.refetch,
    hasMore: query.hasNextPage,
    isFetchingMore: query.isFetchingNextPage,
    loadMore: () => query.fetchNextPage(),
    createItem: createItem.mutateAsync,
    openItem,
    deleteItem: deleteItem.mutateAsync,
  };
}
