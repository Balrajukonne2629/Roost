import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { notificationService } from "@/lib/services/notification.service";

export type VaultKind = "file" | "link" | "drive" | "github" | "youtube" | "note";

export interface VaultItem {
  id: string;
  created_by: string;
  title: string;
  folder: string;
  kind: VaultKind;
  url: string | null;
  storage_path: string | null;
  mime: string | null;
  size_bytes: number;
  tags: string[];
  pinned: boolean;
  favorite: boolean;
  created_at: string;
  updated_at: string;
}

interface Ctx {
  items: VaultItem[];
  ready: boolean;
  addLink: (input: { title: string; url: string; folder: string; kind: VaultKind; tags?: string[] }) => Promise<void>;
  uploadFile: (file: File, folder: string, tags?: string[]) => Promise<void>;
  toggleFavorite: (id: string) => Promise<void>;
  togglePin: (id: string) => Promise<void>;
  remove: (item: VaultItem) => Promise<void>;
  signedUrl: (path: string) => Promise<string | null>;
}

const VaultCtx = createContext<Ctx | null>(null);

export const DEFAULT_FOLDERS = [
  "Semester", "DSA", "Machine Learning", "DBMS", "Operating Systems",
  "Projects", "Placement", "GATE", "Research", "Hackathons", "Notes", "General",
];

function detectLinkKind(url: string): VaultKind {
  const u = url.toLowerCase();
  if (u.includes("drive.google.com") || u.includes("docs.google.com")) return "drive";
  if (u.includes("github.com")) return "github";
  if (u.includes("youtube.com") || u.includes("youtu.be")) return "youtube";
  return "link";
}

export function detectKindFromUrl(url: string) { return detectLinkKind(url); }

export function VaultProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [items, setItems] = useState<VaultItem[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase.from("vault_items").select("*").order("created_at", { ascending: false });
      if (!cancelled && data) setItems(data as VaultItem[]);
      setReady(true);
    })();
    const ch = supabase
      .channel("vault_items_rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "vault_items" }, (p) => {
        setItems((prev) => {
          if (p.eventType === "INSERT") return [p.new as VaultItem, ...prev.filter((i) => i.id !== (p.new as VaultItem).id)];
          if (p.eventType === "UPDATE") return prev.map((i) => (i.id === (p.new as VaultItem).id ? (p.new as VaultItem) : i));
          if (p.eventType === "DELETE") return prev.filter((i) => i.id !== (p.old as VaultItem).id);
          return prev;
        });
      })
      .subscribe();
    return () => { cancelled = true; supabase.removeChannel(ch); };
  }, []);

  const addLink: Ctx["addLink"] = useCallback(async ({ title, url, folder, kind, tags }) => {
    if (!user) throw new Error("Not signed in");
    const { error } = await supabase.from("vault_items").insert({
      created_by: user.id, title, url, folder, kind, tags: tags ?? [],
    });
    if (error) throw error;
  }, [user]);

  const uploadFile: Ctx["uploadFile"] = useCallback(async (file, folder, tags) => {
    const startTime = Date.now();
    console.log("[UPLOAD_TRACE] UPLOAD STEP 2: File object metadata", {
      timestamp: startTime,
      name: file.name,
      size: file.size,
      lastModified: file.lastModified,
      type: file.type,
    });

    if (!user) throw new Error("Not signed in");
    const safe = file.name.replace(/[^\w.\-]+/g, "_");
    const path = `${user.id}/${crypto.randomUUID()}-${safe}`;

    console.log("[UPLOAD_TRACE] UPLOAD STEP 4: Upload begins for file", { name: file.name, path });
    console.log("[UPLOAD_TRACE] UPLOAD STEP 5: Supabase upload called", { path, contentType: file.type });

    const { data: upData, error: upErr } = await supabase.storage.from("vault").upload(path, file, {
      cacheControl: "3600", upsert: false, contentType: file.type || undefined,
    });

    if (upErr) {
      console.error("[UPLOAD_TRACE] UPLOAD STEP 7: Upload failed", {
        timestamp: Date.now(),
        elapsedMs: Date.now() - startTime,
        error: upErr,
        fileName: file.name,
      });
      throw upErr;
    }

    console.log("[UPLOAD_TRACE] UPLOAD STEP 6: Upload completed successfully", {
      timestamp: Date.now(),
      elapsedMs: Date.now() - startTime,
      upData,
    });

    const { data: inserted, error } = await supabase.from("vault_items").insert({
      created_by: user.id, title: file.name, folder, kind: "file",
      storage_path: path, mime: file.type || null, size_bytes: file.size, tags: tags ?? [],
    }).select().single();

    if (error) throw error;

    notificationService.dispatchNotification({
      type: "resource_uploaded",
      title: "New Resource Uploaded",
      description: `Resource "${file.name}" was uploaded to ${folder}.`,
      user_id: user.id,
      entity_type: "vault_item",
      entity_id: inserted?.id || null,
    });
  }, [user]);

  const toggleFavorite: Ctx["toggleFavorite"] = useCallback(async (id) => {
    const it = items.find((i) => i.id === id); if (!it) return;
    await supabase.from("vault_items").update({ favorite: !it.favorite }).eq("id", id);
  }, [items]);

  const togglePin: Ctx["togglePin"] = useCallback(async (id) => {
    const it = items.find((i) => i.id === id); if (!it) return;
    await supabase.from("vault_items").update({ pinned: !it.pinned }).eq("id", id);
  }, [items]);

  const remove: Ctx["remove"] = useCallback(async (item) => {
    if (item.storage_path) await supabase.storage.from("vault").remove([item.storage_path]);
    await supabase.from("vault_items").delete().eq("id", item.id);
  }, []);

  const signedUrl: Ctx["signedUrl"] = useCallback(async (path) => {
    const { data } = await supabase.storage.from("vault").createSignedUrl(path, 60 * 60);
    return data?.signedUrl ?? null;
  }, []);

  const value = useMemo<Ctx>(() => ({ items, ready, addLink, uploadFile, toggleFavorite, togglePin, remove, signedUrl }),
    [items, ready, addLink, uploadFile, toggleFavorite, togglePin, remove, signedUrl]);

  return <VaultCtx.Provider value={value}>{children}</VaultCtx.Provider>;
}

const FALLBACK: Ctx = {
  items: [], ready: false,
  addLink: async () => {}, uploadFile: async () => {},
  toggleFavorite: async () => {}, togglePin: async () => {},
  remove: async () => {}, signedUrl: async () => null,
};

export function useVault() {
  const c = useContext(VaultCtx);
  if (!c) return FALLBACK;
  return c;
}

export function formatBytes(n: number) {
  if (!n) return "0 B";
  const k = 1024, u = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(k)));
  return `${(n / Math.pow(k, i)).toFixed(i ? 1 : 0)} ${u[i]}`;
}
