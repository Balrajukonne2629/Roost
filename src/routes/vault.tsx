import { createFileRoute, useSearch } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useVault, DEFAULT_FOLDERS, detectKindFromUrl, formatBytes, type VaultItem } from "@/lib/vault";
import { useAuth } from "@/lib/auth";
import { useNetworkStatus, offlineResourceManager, type ResourceOfflineState, type DownloadedResource } from "@/lib/offline";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  BookOpen, Plus, ExternalLink, Github, Youtube, Link2, FileText, Star, Pin, Trash2, Upload, Search,
  Download, CheckCircle2, RefreshCw, Loader2, WifiOff, HardDrive, AlertCircle
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface VaultSearch {
  tab?: "all" | "pinned" | "favorites" | "offline" | "downloads";
  [key: string]: unknown;
}

export const Route = createFileRoute("/vault")({
  validateSearch: (search: Record<string, unknown>): VaultSearch => {
    const validTabs = ["all", "pinned", "favorites", "offline", "downloads"];
    const tab = validTabs.includes(search.tab as string) ? (search.tab as any) : "all";
    return {
      ...search,
      tab,
    };
  },
  head: () => ({
    meta: [
      { title: "Knowledge Vault · Roost" },
      { name: "description", content: "Shared notes, files, links, and offline downloads for your team." },
      { property: "og:title", content: "Knowledge Vault · Roost" },
      { property: "og:description", content: "Shared notes, files, links, and offline downloads for your team." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: VaultPage,
});

const iconFor: Record<string, typeof FileText> = {
  file: FileText, link: Link2, drive: Link2, github: Github, youtube: Youtube, note: FileText,
};

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
  } catch {
    return iso;
  }
}

function VaultPage() {
  const search = useSearch({ from: "/vault" });
  const { items, addLink, uploadFile, toggleFavorite, togglePin, remove, signedUrl } = useVault();
  const { user } = useAuth();
  const { isOffline } = useNetworkStatus();

  const [q, setQ] = useState("");
  const [folder, setFolder] = useState<string>("all");
  const [tab, setTab] = useState<"all" | "pinned" | "favorites" | "offline" | "downloads">(() =>
    search.tab === "downloads" ? "downloads" : (search.tab || "all")
  );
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

  // Downloads Manager metrics
  const downloadedResources = offlineResourceManager.getDownloadedResources();
  const processedResources = useMemo(() => {
    const remoteMap = new Map<string, VaultItem>();
    items.forEach((r) => remoteMap.set(r.id, r));

    return downloadedResources.map((dl) => {
      const remote = remoteMap.get(dl.id);
      const effectiveMetadata = remote || dl.metadata;
      const state: ResourceOfflineState = remote
        ? offlineResourceManager.getOfflineState(remote)
        : "available_offline";

      return {
        ...dl,
        effectiveMetadata,
        state,
      };
    });
  }, [downloadedResources, items]);

  const totalDownloaded = processedResources.length;
  const totalStorageBytes = processedResources.reduce((acc, r) => acc + (r.effectiveMetadata.size_bytes || 0), 0);
  const availableOfflineCount = processedResources.filter((r) => r.state === "available_offline").length;
  const updateAvailableCount = processedResources.filter((r) => r.state === "update_available").length;

  const handleClearAllDownloads = async () => {
    if (!confirm("Remove all offline downloads from this device?")) return;
    try {
      await offlineResourceManager.clearAllDownloads();
      toast.success("Cleared all offline downloads");
    } catch {
      toast.error("Failed to clear downloads");
    }
  };

  const filteredDownloads = useMemo(() => {
    return processedResources.filter((r) => {
      if (q && !`${r.effectiveMetadata.title} ${r.effectiveMetadata.folder} ${(r.effectiveMetadata.tags || []).join(" ")}`.toLowerCase().includes(q.toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [processedResources, q]);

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
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">Library</div>
          <h1 className="text-xl font-bold tracking-tight mt-0.5">Knowledge Vault</h1>
        </div>
        {!isOffline && tab !== "downloads" && (
          <div className="flex flex-wrap gap-2">
            <UploadDialog onUpload={uploadFile} folders={folders} />
            <AddLinkDialog onAdd={addLink} folders={folders} />
          </div>
        )}
      </div>

      <div className="flex flex-col md:flex-row gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={tab === "downloads" ? "Search downloaded files…" : "Search titles and tags…"}
            className="pl-8 h-8 text-[12.5px]"
          />
        </div>

        {tab !== "downloads" && (
          <select
            value={folder}
            onChange={(e) => setFolder(e.target.value)}
            className="h-8 rounded-md border bg-background text-[12.5px] px-2"
          >
            <option value="all">All folders</option>
            {folders.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        )}

        <Tabs value={tab} onValueChange={(v) => setTab(v as any)}>
          <TabsList className="h-8">
            <TabsTrigger value="all" className="text-[12px]">All</TabsTrigger>
            <TabsTrigger value="pinned" className="text-[12px]">Pinned</TabsTrigger>
            <TabsTrigger value="favorites" className="text-[12px]">Favorites</TabsTrigger>
            <TabsTrigger value="offline" className="text-[12px]">Offline</TabsTrigger>
            <TabsTrigger value="downloads" className="text-[12px] gap-1">
              <Download className="w-3 h-3" /> Downloads ({totalDownloaded})
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {tab === "downloads" ? (
        <div className="space-y-4">
          {/* Storage Summary Bar */}
          <div className="hive-card p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-muted/20">
            <div className="space-y-0.5">
              <div className="text-[13px] font-medium flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-muted-foreground" />
                <span>Offline Storage Metrics</span>
              </div>
              <p className="text-[11.5px] text-muted-foreground">
                Total downloaded items: <span className="font-semibold text-foreground">{totalDownloaded}</span> · Storage used: <span className="font-semibold text-foreground">{formatBytes(totalStorageBytes)}</span>
                {updateAvailableCount > 0 && (
                  <span className="text-amber-600 dark:text-amber-400 font-medium"> · {updateAvailableCount} updates available</span>
                )}
              </p>
            </div>

            <Button
              variant="destructive"
              size="sm"
              onClick={handleClearAllDownloads}
              disabled={totalDownloaded === 0}
              className="h-8 text-[12px] gap-1.5 self-start sm:self-auto"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear All Downloads</span>
            </Button>
          </div>

          {totalDownloaded === 0 ? (
            <div className="hive-card p-10 text-center text-[13px] text-muted-foreground">
              <Download className="w-6 h-6 mx-auto mb-2 opacity-40" />
              No offline downloads saved on this device. Download items from Knowledge Vault for offline access.
            </div>
          ) : filteredDownloads.length === 0 ? (
            <div className="hive-card p-10 text-center text-[13px] text-muted-foreground">
              <Search className="w-5 h-5 mx-auto mb-2 opacity-40" />
              No downloads match your search query.
            </div>
          ) : (
            <div className="hive-card divide-y overflow-hidden">
              {filteredDownloads.map((res) => {
                const item = res.effectiveMetadata;
                return (
                  <div key={res.id} className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 py-3 hover:bg-muted/20 transition-colors">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[13px] font-medium text-foreground truncate max-w-sm">
                          {item.title}
                        </span>

                        {res.state === "available_offline" && (
                          <Badge variant="secondary" className="gap-1 text-[9.5px] px-1.5 py-0 bg-emerald-500/10 text-emerald-600 border-emerald-500/20 font-normal">
                            <CheckCircle2 className="w-2.5 h-2.5" /> Available Offline
                          </Badge>
                        )}

                        {res.state === "update_available" && (
                          <Badge variant="secondary" className="gap-1 text-[9.5px] px-1.5 py-0 bg-amber-500/10 text-amber-600 border-amber-500/20 font-normal">
                            <AlertCircle className="w-2.5 h-2.5" /> Update Available
                          </Badge>
                        )}
                      </div>

                      <div className="text-[11px] text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>Folder: <span className="text-foreground/80">{item.folder}</span></span>
                        <span>·</span>
                        <span>Downloaded: <span className="text-foreground/80">{formatTime(res.downloadedAt)}</span></span>
                        {item.size_bytes ? (
                          <>
                            <span>·</span>
                            <span>Size: <span className="text-foreground/80">{formatBytes(item.size_bytes)}</span></span>
                          </>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          if (res.contentData) {
                            window.open(res.contentData, "_blank");
                            toast.info(`Opened offline copy of "${item.title}"`);
                          } else {
                            toast.error(`No offline content found for "${item.title}"`);
                          }
                        }}
                        className="h-7 px-2 text-[11px] gap-1 hover:bg-muted text-muted-foreground hover:text-foreground"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Open Offline</span>
                      </Button>

                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleRemoveDownload(res.id, item.title)}
                        className="h-7 px-2 text-[11px] gap-1 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : filtered.length === 0 ? (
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

function AddLinkDialog({ onAdd, folders }: { onAdd: (payload: { title: string; url: string; folder: string; tags: string[]; kind: VaultItem["kind"] }) => Promise<any>; folders: string[] }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [folder, setFolder] = useState(folders[0] ?? "General");
  const [tags, setTags] = useState("");
  const [busy, setBusy] = useState(false);

  const onUrlChange = (u: string) => {
    setUrl(u);
    if (!title) {
      try { const host = new URL(u).hostname.replace(/^www\./, ""); setTitle(host); } catch { /* ignore */ }
    }
  };

  const submit = async () => {
    if (!url.trim()) { toast.error("URL is required"); return; }
    setBusy(true);
    try {
      const kind = detectKindFromUrl(url.trim());
      await onAdd({
        title: title.trim() || url.trim(),
        url: url.trim(),
        folder,
        tags: tags.split(",").map((s) => s.trim()).filter(Boolean),
        kind,
      });
      toast.success("Link added");
      setOpen(false);
      setUrl(""); setTitle(""); setTags("");
    } finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="h-8 gap-1.5 text-[12.5px]"><Link2 className="w-3.5 h-3.5" /> Add link</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Add link</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <Input value={url} onChange={(e) => onUrlChange(e.target.value)} placeholder="https://…" autoFocus />
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" />
          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="text-[11px] text-muted-foreground mb-1">Folder</div>
              <Input value={folder} onChange={(e) => setFolder(e.target.value)} list="folders-list" />
              <datalist id="folders-list">{folders.map((f) => <option key={f} value={f} />)}</datalist>
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground mb-1">Tags (comma-separated)</div>
              <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="react, thesis" />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={submit} disabled={busy}>{busy ? "Adding…" : "Add"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function UploadDialog({ onUpload, folders }: { onUpload: (file: File, folder: string, tags: string[]) => Promise<any>; folders: string[] }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [folder, setFolder] = useState(folders[0] ?? "General");
  const [tags, setTags] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const submit = async () => {
    if (!file) { toast.error("Choose a file"); return; }
    setBusy(true);
    try {
      await onUpload(file, folder, tags.split(",").map((s) => s.trim()).filter(Boolean));
      toast.success("File uploaded");
      setOpen(false);
      setFile(null); setTags("");
    } finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="h-8 gap-1.5 text-[12.5px]"><Upload className="w-3.5 h-3.5" /> Upload file</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Upload file</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <input ref={inputRef} type="file" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <div
            onClick={() => inputRef.current?.click()}
            className="border-2 border-dashed rounded-lg p-6 text-center cursor-pointer hover:bg-accent/40 transition-colors"
          >
            {file ? (
              <div className="text-[13px]"><span className="font-medium">{file.name}</span> <span className="text-muted-foreground">({formatBytes(file.size)})</span></div>
            ) : (
              <div className="text-[13px] text-muted-foreground">Click to pick a file (PDF, slides, images, docs)</div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="text-[11px] text-muted-foreground mb-1">Folder</div>
              <Input value={folder} onChange={(e) => setFolder(e.target.value)} list="folders-list-u" />
              <datalist id="folders-list-u">{folders.map((f) => <option key={f} value={f} />)}</datalist>
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground mb-1">Tags (comma-separated)</div>
              <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="syllabus, notes" />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={submit} disabled={busy || !file}>{busy ? "Uploading…" : "Upload"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
