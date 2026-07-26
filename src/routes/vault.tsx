import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useVault, DEFAULT_FOLDERS, detectKindFromUrl, formatBytes, type VaultItem } from "@/lib/vault";
import { useAuth } from "@/lib/auth";
import { useNetworkStatus, offlineResourceManager, type ResourceOfflineState } from "@/lib/offline";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  BookOpen, Plus, ExternalLink, Github, Youtube, Link2, FileText, Star, Pin, Trash2, Upload, Search,
  Download, CheckCircle2, RefreshCw, Loader2, WifiOff
} from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/vault")({
  head: () => ({
    meta: [
      { title: "Knowledge Vault · Roost" },
      { name: "description", content: "Shared notes, files, and links for your team." },
      { property: "og:title", content: "Knowledge Vault · Roost" },
      { property: "og:description", content: "Shared notes, files, and links for your team." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: VaultPage,
});

const iconFor: Record<string, typeof FileText> = {
  file: FileText, link: Link2, drive: Link2, github: Github, youtube: Youtube, note: FileText,
};

function VaultPage() {
  const { items, addLink, uploadFile, toggleFavorite, togglePin, remove, signedUrl } = useVault();
  const { user } = useAuth();
  const { isOffline } = useNetworkStatus();

  const [q, setQ] = useState("");
  const [folder, setFolder] = useState<string>("all");
  const [tab, setTab] = useState<"all" | "pinned" | "favorites" | "offline">("all");
  const [, setTick] = useState(0);

  // Subscribe to offline manager state changes
  useEffect(() => {
    return offlineResourceManager.subscribe(() => {
      setTick((t) => t + 1);
    });
  }, []);

  const filtered = useMemo(() => {
    return items.filter((i) => {
      if (isOffline && !offlineResourceManager.isDownloaded(i.id)) return false;
      if (folder !== "all" && i.folder !== folder) return false;
      if (tab === "pinned" && !i.pinned) return false;
      if (tab === "favorites" && !i.favorite) return false;
      if (tab === "offline" && !offlineResourceManager.isDownloaded(i.id)) return false;
      if (q && !`${i.title} ${i.tags.join(" ")}`.toLowerCase().includes(q.toLowerCase())) return false;
      return true;
    });
  }, [items, q, folder, tab, isOffline]);

  const folders = useMemo(() => {
    const s = new Set<string>(DEFAULT_FOLDERS);
    items.forEach((i) => s.add(i.folder));
    return Array.from(s);
  }, [items]);

  const openItem = async (it: VaultItem) => {
    if (isOffline) {
      const local = offlineResourceManager.getLocalResource(it.id);
      if (local && local.contentData) {
        window.open(local.contentData, "_blank");
        toast.info(`Opened offline copy of "${it.title}"`);
      } else {
        toast.error(`Offline: "${it.title}" has not been downloaded for offline use.`);
      }
      return;
    }

    if (it.kind === "file" && it.storage_path) {
      const url = await signedUrl(it.storage_path);
      if (url) window.open(url, "_blank");
    } else if (it.url) {
      window.open(it.url, "_blank");
    }
  };

  const handleDownload = async (it: VaultItem) => {
    try {
      await offlineResourceManager.downloadResource(it, async (item) => {
        if (item.kind === "file" && item.storage_path) {
          const url = await signedUrl(item.storage_path);
          if (url) {
            try {
              const res = await fetch(url);
              const blob = await res.blob();
              return new Promise<string>((resolve) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result as string);
                reader.readAsDataURL(blob);
              });
            } catch {
              return url;
            }
          }
        }
        return item.url || null;
      });
      toast.success(`Downloaded "${it.title}" for offline use`);
    } catch {
      toast.error(`Failed to download "${it.title}"`);
    }
  };

  const handleRemoveDownload = async (id: string, title: string) => {
    await offlineResourceManager.removeDownload(id);
    toast.info(`Removed offline copy of "${title}"`);
  };

  return (
    <div className="p-4 lg:p-6 max-w-[1400px] mx-auto space-y-4">
      {/* Offline Banner */}
      {isOffline && (
        <div className="hive-card p-3 bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400 text-[12.5px] flex items-center gap-2">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>You are currently offline. Showing resources available locally on your device.</span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Library</div>
          <h1 className="text-lg font-semibold tracking-tight mt-0.5">Knowledge vault</h1>
        </div>
        {!isOffline && (
          <div className="flex flex-wrap gap-2">
            <UploadDialog onUpload={uploadFile} folders={folders} />
            <AddLinkDialog onAdd={addLink} folders={folders} />
          </div>
        )}
      </div>

      <div className="flex flex-col md:flex-row gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search titles and tags…" className="pl-8 h-8 text-[12.5px]" />
        </div>
        <select value={folder} onChange={(e) => setFolder(e.target.value)} className="h-8 rounded-md border bg-background text-[12.5px] px-2">
          <option value="all">All folders</option>
          {folders.map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
        <Tabs value={tab} onValueChange={(v) => setTab(v as "all" | "pinned" | "favorites" | "offline")}>
          <TabsList className="h-8">
            <TabsTrigger value="all" className="text-[12px]">All</TabsTrigger>
            <TabsTrigger value="pinned" className="text-[12px]">Pinned</TabsTrigger>
            <TabsTrigger value="favorites" className="text-[12px]">Favorites</TabsTrigger>
            <TabsTrigger value="offline" className="text-[12px]">Downloaded</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {filtered.length === 0 ? (
        <div className="hive-card p-10 text-center text-[13px] text-muted-foreground">
          <BookOpen className="w-5 h-5 mx-auto mb-2 opacity-40" />
          {isOffline
            ? "No downloaded resources available offline."
            : "Nothing here yet. Upload files or add links."}
        </div>
      ) : (
        <div className="hive-card divide-y">
          {filtered.map((it) => {
            const Icon = iconFor[it.kind] ?? FileText;
            const isOwner = user?.id === it.created_by;
            const offlineState: ResourceOfflineState = offlineResourceManager.getOfflineState(it);

            return (
              <div key={it.id} className="flex flex-wrap sm:flex-nowrap items-center gap-2 px-3 py-2">
                <Icon className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <button onClick={() => openItem(it)} className="min-w-0 flex-1 basis-full sm:basis-auto text-left group">
                  <div className="text-[13px] truncate group-hover:underline flex items-center gap-2">
                    <span>{it.title}</span>
                    {offlineState === "available_offline" && (
                      <Badge variant="secondary" className="text-[9.5px] px-1.5 py-0 font-normal bg-emerald-500/10 text-emerald-600 border-emerald-500/20">
                        Downloaded
                      </Badge>
                    )}
                    {offlineState === "update_available" && (
                      <Badge variant="secondary" className="text-[9.5px] px-1.5 py-0 font-normal bg-amber-500/10 text-amber-600 border-amber-500/20">
                        Update Available
                      </Badge>
                    )}
                  </div>
                  <div className="text-[11px] text-muted-foreground truncate">
                    {it.folder}
                    {it.kind === "file" && it.size_bytes ? ` · ${formatBytes(it.size_bytes)}` : ""}
                    {it.tags.length ? ` · ${it.tags.join(", ")}` : ""}
                  </div>
                </button>

                {/* Offline download actions */}
                {!isOffline && (
                  <>
                    {offlineState === "cloud_only" && (
                      <button onClick={() => handleDownload(it)} className="p-1 rounded hover:bg-muted" title="Download for offline use">
                        <Download className="w-3.5 h-3.5 text-muted-foreground hover:text-foreground" />
                      </button>
                    )}
                    {offlineState === "downloading" && (
                      <span className="p-1" title="Downloading for offline use...">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />
                      </span>
                    )}
                    {offlineState === "available_offline" && (
                      <button onClick={() => handleRemoveDownload(it.id, it.title)} className="p-1 rounded hover:bg-muted text-emerald-600" title="Downloaded (click to remove offline copy)">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {offlineState === "update_available" && (
                      <button onClick={() => handleDownload(it)} className="p-1 rounded hover:bg-muted text-amber-600" title="Update Available (click to update offline copy)">
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </>
                )}

                <button onClick={() => togglePin(it.id)} className="p-1 rounded hover:bg-muted" title="Pin">
                  <Pin className={`w-3.5 h-3.5 ${it.pinned ? "text-primary fill-primary/30" : "text-muted-foreground"}`} />
                </button>
                <button onClick={() => toggleFavorite(it.id)} className="p-1 rounded hover:bg-muted" title="Favorite">
                  <Star className={`w-3.5 h-3.5 ${it.favorite ? "text-yellow-500 fill-yellow-500/40" : "text-muted-foreground"}`} />
                </button>
                <button onClick={() => openItem(it)} className="p-1 rounded hover:bg-muted" title="Open">
                  <ExternalLink className="w-3.5 h-3.5 text-muted-foreground" />
                </button>
                {isOwner && !isOffline && (
                  <button onClick={() => { if (confirm("Delete this item?")) void remove(it); }} className="p-1 rounded hover:bg-muted" title="Delete">
                    <Trash2 className="w-3.5 h-3.5 text-muted-foreground" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function AddLinkDialog({ onAdd, folders }: { onAdd: ReturnType<typeof useVault>["addLink"]; folders: string[] }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(""); const [url, setUrl] = useState("");
  const [folder, setFolder] = useState("General"); const [tags, setTags] = useState("");
  const submit = async () => {
    if (!title.trim() || !url.trim()) return;
    try {
      await onAdd({ title: title.trim(), url: url.trim(), folder, kind: detectKindFromUrl(url), tags: tags.split(",").map(s => s.trim()).filter(Boolean) });
      toast.success("Link added"); setOpen(false); setTitle(""); setUrl(""); setTags("");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="h-8 gap-1.5 text-[12.5px]"><Link2 className="w-3.5 h-3.5" /> Add link</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader><DialogTitle>Add link</DialogTitle></DialogHeader>
        <div className="space-y-2.5">
          <Input placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} className="h-8 text-[12.5px]" />
          <Input placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} className="h-8 text-[12.5px]" />
          <select value={folder} onChange={(e) => setFolder(e.target.value)} className="w-full h-8 rounded-md border bg-background text-[12.5px] px-2">
            {folders.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
          <Input placeholder="Tags (comma-separated)" value={tags} onChange={(e) => setTags(e.target.value)} className="h-8 text-[12.5px]" />
        </div>
        <DialogFooter><Button size="sm" onClick={submit}>Add</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function UploadDialog({ onUpload, folders }: { onUpload: ReturnType<typeof useVault>["uploadFile"]; folders: string[] }) {
  const renderCountRef = useRef(0);
  renderCountRef.current += 1;

  const [open, setOpen] = useState(false);
  const [folder, setFolder] = useState("General"); const [tags, setTags] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const pick = () => inputRef.current?.click();
  const onFiles = async (files: FileList | null) => {
    const now = Date.now();
    console.log("[UPLOAD_TRACE] UPLOAD STEP 1: File selected in onChange", { timestamp: now, fileCount: files?.length ?? 0 });
    console.log("[UPLOAD_TRACE] UPLOAD STEP 3: React rerender count", { renderCount: renderCountRef.current });

    if (!files || !files.length) return;
    setBusy(true);
    try {
      for (const f of Array.from(files)) {
        await onUpload(f, folder, tags.split(",").map(s => s.trim()).filter(Boolean));
      }
      toast.success(`Uploaded ${files.length} file${files.length > 1 ? "s" : ""}`);
      setOpen(false);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Upload failed"); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="h-8 gap-1.5 text-[12.5px]"><Plus className="w-3.5 h-3.5" /> Upload</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader><DialogTitle>Upload files</DialogTitle></DialogHeader>
        <div className="space-y-2.5">
          <select value={folder} onChange={(e) => setFolder(e.target.value)} className="w-full h-8 rounded-md border bg-background text-[12.5px] px-2">
            {folders.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
          <Input placeholder="Tags (comma-separated)" value={tags} onChange={(e) => setTags(e.target.value)} className="h-8 text-[12.5px]" />
          <div
            onDragOver={(e) => { e.preventDefault(); }}
            onDrop={(e) => { e.preventDefault(); void onFiles(e.dataTransfer.files); }}
            className="border-2 border-dashed rounded-md p-6 text-center text-[12.5px] text-muted-foreground cursor-pointer hover:bg-muted/40"
            onClick={pick}
          >
            <Upload className="w-4 h-4 mx-auto mb-1.5 opacity-60" />
            {busy ? "Uploading…" : "Drop files here or click to pick"}
          </div>
          <input ref={inputRef} type="file" multiple className="hidden" onChange={(e) => void onFiles(e.target.files)} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
