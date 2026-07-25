import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { useVault, formatBytes } from "@/lib/vault";
import { HardDrive, FileText, Image as ImageIcon, FileArchive, Film, Music } from "lucide-react";

export const Route = createFileRoute("/storage")({
  head: () => ({
    meta: [
      { title: "Shared Storage · Roost" },
      { name: "description", content: "Team file storage with per-type breakdown and recent uploads." },
      { property: "og:title", content: "Shared Storage · Roost" },
      { property: "og:description", content: "Team file storage with per-type breakdown and recent uploads." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: StoragePage,
});

// Soft cap for the visual bar. Actual Cloud limits are separate.
const CAP_BYTES = 5 * 1024 * 1024 * 1024;

function iconForMime(mime: string | null) {
  const m = (mime || "").toLowerCase();
  if (m.startsWith("image/")) return ImageIcon;
  if (m.startsWith("video/")) return Film;
  if (m.startsWith("audio/")) return Music;
  if (m.includes("zip") || m.includes("compressed")) return FileArchive;
  return FileText;
}

function bucketOf(mime: string | null): string {
  const m = (mime || "").toLowerCase();
  if (m.startsWith("image/")) return "Images";
  if (m.startsWith("video/")) return "Video";
  if (m.startsWith("audio/")) return "Audio";
  if (m.includes("pdf")) return "PDF";
  if (m.includes("zip") || m.includes("compressed")) return "Archives";
  if (m.startsWith("text/")) return "Text";
  return "Other";
}

function StoragePage() {
  const { items } = useVault();
  const files = items.filter((i) => i.kind === "file");
  const used = files.reduce((s, i) => s + i.size_bytes, 0);
  const pct = Math.min(100, (used / CAP_BYTES) * 100);

  const byType = useMemo(() => {
    const m = new Map<string, { count: number; size: number }>();
    files.forEach((f) => {
      const b = bucketOf(f.mime);
      const cur = m.get(b) ?? { count: 0, size: 0 };
      cur.count += 1; cur.size += f.size_bytes;
      m.set(b, cur);
    });
    return Array.from(m.entries()).sort((a, b) => b[1].size - a[1].size);
  }, [files]);

  const recent = files.slice(0, 10);

  return (
    <div className="p-4 lg:p-6 max-w-[1400px] mx-auto space-y-4">
      <div>
        <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Cloud</div>
        <h1 className="text-lg font-semibold tracking-tight mt-0.5">Shared storage</h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className="hive-card p-4 lg:col-span-2">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2 text-[12.5px] font-medium"><HardDrive className="w-3.5 h-3.5" /> Usage</div>
            <div className="text-[11px] text-muted-foreground">{formatBytes(used)} of {formatBytes(CAP_BYTES)}</div>
          </div>
          <div className="h-2 rounded-full bg-muted overflow-hidden">
            <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-3 text-[11px] text-muted-foreground">{files.length} file{files.length === 1 ? "" : "s"} uploaded by the team</div>
        </div>
        <div className="hive-card p-4">
          <div className="text-[12.5px] font-medium mb-2">By type</div>
          {byType.length === 0 ? (
            <div className="text-[12px] text-muted-foreground">No files yet.</div>
          ) : (
            <div className="space-y-1.5">
              {byType.map(([name, v]) => (
                <div key={name} className="flex items-center justify-between text-[12px]">
                  <span>{name}</span>
                  <span className="text-muted-foreground">{v.count} · {formatBytes(v.size)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="hive-card">
        <div className="px-3 py-2 border-b text-[12.5px] font-medium">Recent uploads</div>
        {recent.length === 0 ? (
          <div className="p-6 text-center text-[12.5px] text-muted-foreground">Upload files from the Knowledge Vault.</div>
        ) : (
          <div className="divide-y">
            {recent.map((f) => {
              const Icon = iconForMime(f.mime);
              return (
                <div key={f.id} className="flex items-center gap-2.5 px-3 py-2">
                  <Icon className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] truncate">{f.title}</div>
                    <div className="text-[11px] text-muted-foreground">{f.folder} · {formatBytes(f.size_bytes)}</div>
                  </div>
                  <div className="text-[11px] text-muted-foreground shrink-0">{new Date(f.created_at).toLocaleDateString()}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
