import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useVault, formatBytes, type VaultItem } from "@/lib/vault";
import { useNetworkStatus, offlineResourceManager, type DownloadedResource, type ResourceOfflineState } from "@/lib/offline";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  HardDrive, Download, Trash2, RefreshCw, ExternalLink, Search,
  CheckCircle2, AlertCircle, WifiOff, FileText, Link2, BookOpen
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/offline-downloads")({
  head: () => ({
    meta: [
      { title: "Offline Downloads · Roost" },
      { name: "description", content: "Manage downloaded resources, offline storage, and version updates." },
    ],
  }),
  component: OfflineDownloadsPage,
});

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
  } catch {
    return iso;
  }
}

function OfflineDownloadsPage() {
  const { items: remoteItems, signedUrl, ready } = useVault();
  const { isOffline } = useNetworkStatus();

  const [q, setQ] = useState("");
  const [tab, setTab] = useState<"all" | "downloaded" | "updates">("all");
  const [, setTick] = useState(0);

  // Subscribe to offline manager updates
  useEffect(() => {
    return offlineResourceManager.subscribe(() => {
      setTick((t) => t + 1);
    });
  }, []);

  const downloadedResources = offlineResourceManager.getDownloadedResources();

  // Combine downloaded metadata with latest remote item info to calculate update status
  const processedResources = useMemo(() => {
    const remoteMap = new Map<string, VaultItem>();
    remoteItems.forEach((r) => remoteMap.set(r.id, r));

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
  }, [downloadedResources, remoteItems]);

  // Metrics
  const totalDownloaded = processedResources.length;
  const totalStorageBytes = processedResources.reduce((acc, r) => acc + (r.effectiveMetadata.size_bytes || 0), 0);
  const availableOfflineCount = processedResources.filter((r) => r.state === "available_offline").length;
  const updateAvailableCount = processedResources.filter((r) => r.state === "update_available").length;

  const estimatedUpdateBytes = processedResources
    .filter((r) => r.state === "update_available")
    .reduce((acc, r) => acc + (r.effectiveMetadata.size_bytes || 0), 0);

  // Filtered List
  const filtered = useMemo(() => {
    return processedResources.filter((r) => {
      if (tab === "downloaded" && r.state !== "available_offline") return false;
      if (tab === "updates" && r.state !== "update_available") return false;
      if (q && !`${r.effectiveMetadata.title} ${r.effectiveMetadata.folder} ${(r.effectiveMetadata.tags || []).join(" ")}`.toLowerCase().includes(q.toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [processedResources, tab, q]);

  // Actions
  const handleOpenOffline = (res: DownloadedResource) => {
    if (res.contentData) {
      window.open(res.contentData, "_blank");
      toast.info(`Opened offline copy of "${res.metadata.title}"`);
    } else {
      toast.error(`No offline content payload found for "${res.metadata.title}"`);
    }
  };

  const handleRemoveDownload = async (id: string, title: string) => {
    await offlineResourceManager.removeDownload(id);
    toast.info(`Removed offline copy of "${title}"`);
  };

  const handleClearAll = async () => {
    if (!downloadedResources.length) return;
    if (confirm("Are you sure you want to clear all offline downloads from this device?")) {
      for (const res of downloadedResources) {
        await offlineResourceManager.removeDownload(res.id);
      }
      toast.success("Cleared all offline downloads");
    }
  };

  const handleUpdateDownload = async (res: DownloadedResource & { effectiveMetadata: VaultItem }) => {
    if (isOffline) {
      toast.error("Cannot download updates while offline");
      return;
    }

    try {
      toast.loading(`Updating "${res.effectiveMetadata.title}"...`, { id: `up-${res.id}` });
      await offlineResourceManager.downloadResource(res.effectiveMetadata, async (item) => {
        if (item.kind === "file" && item.storage_path) {
          const url = await signedUrl(item.storage_path);
          if (url) {
            try {
              const fetchRes = await fetch(url);
              const blob = await fetchRes.blob();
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
      toast.success(`Updated "${res.effectiveMetadata.title}"`, { id: `up-${res.id}` });
    } catch {
      toast.error(`Failed to update "${res.effectiveMetadata.title}"`, { id: `up-${res.id}` });
    }
  };

  return (
    <div className="p-4 lg:p-6 max-w-[1400px] mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Storage</div>
          <h1 className="text-lg font-semibold tracking-tight mt-0.5">Offline Downloads</h1>
        </div>

        {isOffline && (
          <Badge variant="secondary" className="gap-1.5 text-[11px] bg-amber-500/10 text-amber-600 border-amber-500/20 font-medium self-start sm:self-auto">
            <WifiOff className="w-3.5 h-3.5" /> Offline Mode Active
          </Badge>
        )}
      </div>

      {/* Overview Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="hive-card p-4">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Total Downloaded</div>
          <div className="text-2xl font-semibold tracking-tight mt-1">{totalDownloaded}</div>
        </div>

        <div className="hive-card p-4">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium font-medium">Storage Used</div>
          <div className="text-2xl font-semibold tracking-tight mt-1">{formatBytes(totalStorageBytes)}</div>
        </div>

        <div className="hive-card p-4">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Available Offline</div>
          <div className="text-2xl font-semibold tracking-tight mt-1 text-emerald-600 dark:text-emerald-400">
            {availableOfflineCount}
          </div>
        </div>

        <div className="hive-card p-4">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Updates Available</div>
          <div className={cn("text-2xl font-semibold tracking-tight mt-1", updateAvailableCount > 0 && "text-amber-600 dark:text-amber-400")}>
            {updateAvailableCount}
          </div>
        </div>
      </div>

      {/* Storage & Clear All Card */}
      <div className="hive-card p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-muted/20">
        <div className="space-y-0.5">
          <div className="text-[13px] font-medium flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-muted-foreground" />
            <span>Local Device Storage Summary</span>
          </div>
          <p className="text-[11.5px] text-muted-foreground">
            Total space used: <span className="font-medium text-foreground">{formatBytes(totalStorageBytes)}</span>
            {updateAvailableCount > 0 && (
              <> · Estimated space after updates: <span className="font-medium text-foreground">{formatBytes(totalStorageBytes + estimatedUpdateBytes)}</span></>
            )}
          </p>
        </div>

        <Button
          variant="destructive"
          size="sm"
          onClick={handleClearAll}
          disabled={totalDownloaded === 0}
          className="h-8 text-[12px] gap-1.5 self-start sm:self-auto"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Clear All Downloads</span>
        </Button>
      </div>

      {/* Filtering & Search Bar */}
      <div className="flex flex-col md:flex-row gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search downloaded resources by title or tag..."
            className="pl-8 h-8 text-[12.5px]"
          />
        </div>

        <Tabs value={tab} onValueChange={(v) => setTab(v as "all" | "downloaded" | "updates")}>
          <TabsList className="h-8">
            <TabsTrigger value="all" className="text-[12px]">All ({totalDownloaded})</TabsTrigger>
            <TabsTrigger value="downloaded" className="text-[12px]">Available ({availableOfflineCount})</TabsTrigger>
            <TabsTrigger value="updates" className="text-[12px]">Updates ({updateAvailableCount})</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* Downloaded Resources Content */}
      {!ready ? (
        <div className="hive-card p-8 space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-10 animate-pulse bg-muted rounded-md" />
          ))}
        </div>
      ) : totalDownloaded === 0 ? (
        <div className="hive-card p-10 text-center text-[13px] text-muted-foreground">
          <BookOpen className="w-6 h-6 mx-auto mb-2 opacity-40" />
          No offline downloads saved on this device. Download items from Knowledge Vault for offline access.
        </div>
      ) : filtered.length === 0 ? (
        <div className="hive-card p-10 text-center text-[13px] text-muted-foreground">
          <Search className="w-5 h-5 mx-auto mb-2 opacity-40" />
          No downloads match your search or selected filter.
        </div>
      ) : (
        <div className="hive-card divide-y overflow-hidden">
          {filtered.map((res) => {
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

                    {res.state === "downloading" && (
                      <Badge variant="secondary" className="gap-1 text-[9.5px] px-1.5 py-0 bg-blue-500/10 text-blue-600 border-blue-500/20 font-normal animate-pulse">
                        <RefreshCw className="w-2.5 h-2.5 animate-spin" /> Downloading...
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

                {/* Actions */}
                <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                  {res.state === "update_available" && !isOffline && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleUpdateDownload(res)}
                      className="h-7 px-2 text-[11px] gap-1 border-amber-500/30 text-amber-600 hover:bg-amber-500/10"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Update</span>
                    </Button>
                  )}

                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleOpenOffline(res)}
                    className="h-7 px-2 text-[11px] gap-1 hover:bg-muted text-muted-foreground hover:text-foreground"
                    title="Open local offline copy"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Open Offline</span>
                  </Button>

                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleRemoveDownload(res.id, item.title)}
                    className="h-7 px-2 text-[11px] gap-1 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                    title="Remove offline download"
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
  );
}
