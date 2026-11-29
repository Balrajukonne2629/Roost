import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Megaphone, Pin, PinOff, Plus, MoreHorizontal, Trash2, Pencil, Paperclip,
  FileText, Image as ImageIcon, ExternalLink, Loader2, X, Calendar,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { colorForId, initialsFromName, useAuth, type Profile } from "@/lib/auth";
import { openQuickAdd } from "@/lib/hive-store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/announcements")({
  head: () => ({
    meta: [
      { title: "Announcements · Roost" },
      { name: "description", content: "Pinned posts, exam schedule changes, and team updates in a single feed." },
      { property: "og:title", content: "Announcements · Roost" },
      { property: "og:description", content: "Team announcements with attachments, pins, and due dates." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AnnouncementsPage,
});

interface Attachment {
  path: string;
  name: string;
  type: string;
  size: number;
}

interface Announcement {
  id: string;
  created_by: string;
  title: string;
  body: string | null;
  pinned: boolean;
  due_date: string | null;
  attachments: Attachment[];
  created_at: string;
  updated_at: string;
}

export function AnnouncementsPage() {
  const { user } = useAuth();
  const [rows, setRows] = useState<Announcement[]>([]);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Announcement | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("announcements")
      .select("*")
      .order("pinned", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) { toast.error(error.message); return; }
    setRows((data ?? []) as unknown as Announcement[]);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      await load();
      const { data: pdata } = await supabase.from("profiles").select("*");
      if (!cancelled && pdata) {
        const map: Record<string, Profile> = {};
        for (const p of pdata as unknown as Profile[]) map[p.id] = p;
        setProfiles(map);
      }
      if (!cancelled) setLoading(false);
    })();
    const ch = supabase
      .channel("announcements_rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "announcements" }, () => { void load(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, (payload) => {
        const p = payload.new as Profile | null;
        if (p?.id) setProfiles((m) => ({ ...m, [p.id]: p }));
      })
      .subscribe();
    return () => { cancelled = true; supabase.removeChannel(ch); };
  }, [load]);

  const sorted = useMemo(
    () => [...rows].sort((a, b) => Number(b.pinned) - Number(a.pinned) || +new Date(b.created_at) - +new Date(a.created_at)),
    [rows],
  );

  const togglePin = async (a: Announcement) => {
    const { error } = await supabase.from("announcements").update({ pinned: !a.pinned }).eq("id", a.id);
    if (error) toast.error(error.message);
    else toast.success(a.pinned ? "Unpinned" : "Pinned to top");
  };

  const remove = async (a: Announcement) => {
    if (!confirm(`Delete "${a.title}"?`)) return;
    // best-effort clean attachments
    if (a.attachments?.length) {
      await supabase.storage.from("announcements").remove(a.attachments.map((x) => x.path)).catch(() => {});
    }
    const { error } = await supabase.from("announcements").delete().eq("id", a.id);
    if (error) toast.error(error.message);
    else toast.success("Announcement deleted");
  };

  return (
    <div className="p-4 lg:p-6 max-w-[900px] mx-auto space-y-5">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Team</div>
          <h1 className="text-lg font-semibold tracking-tight mt-0.5 truncate">Announcements</h1>
        </div>
        <div className="flex gap-1.5 shrink-0">
          <Button size="sm" variant="outline" onClick={() => openQuickAdd("announcement")} className="h-8 gap-1.5 text-[12.5px] hidden sm:inline-flex">
            <Plus className="w-3.5 h-3.5" /> Quick post
          </Button>
          <Button size="sm" onClick={() => setCreating(true)} className="h-8 gap-1.5 text-[12.5px]">
            <Plus className="w-3.5 h-3.5" /> New announcement
          </Button>
        </div>
      </header>

      {loading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => <div key={i} className="hive-card h-24 animate-pulse" />)}
        </div>
      ) : sorted.length === 0 ? (
        <div className="hive-card p-10 text-center text-[13px] text-muted-foreground">
          <Megaphone className="w-5 h-5 mx-auto mb-2 opacity-40" />
          No announcements yet. Post the first one to keep the team in the loop.
        </div>
      ) : (
        <div className="space-y-2.5">
          {sorted.map((a) => (
            <AnnouncementCard
              key={a.id}
              a={a}
              author={profiles[a.created_by]}
              isMine={a.created_by === user?.id}
              onPin={() => togglePin(a)}
              onEdit={() => setEditing(a)}
              onDelete={() => remove(a)}
            />
          ))}
        </div>
      )}

      <AnnouncementEditor
        open={creating || !!editing}
        onOpenChange={(v) => { if (!v) { setCreating(false); setEditing(null); } }}
        editing={editing}
      />
    </div>
  );
}

function AnnouncementCard({
  a, author, isMine, onPin, onEdit, onDelete,
}: {
  a: Announcement;
  author?: Profile;
  isMine: boolean;
  onPin: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const name = author?.full_name || "Teammate";
  const color = colorForId(a.created_by);
  const dueSoon = a.due_date && new Date(a.due_date).getTime() - Date.now() < 3 * 24 * 3600 * 1000;

  return (
    <div className={cn("hive-card p-3.5 sm:p-4 relative group", a.pinned && "ring-1 ring-primary/30")}>
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-3 items-start">
        <Avatar className="w-8 h-8 border shrink-0">
          {author?.avatar_url && <AvatarImage src={author.avatar_url} alt={name} />}
          <AvatarFallback className="text-[10px]" style={{ backgroundColor: color + "22", color }}>
            {initialsFromName(name)}
          </AvatarFallback>
        </Avatar>

        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            {a.pinned && (
              <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-primary">
                <Pin className="w-2.5 h-2.5" /> Pinned
              </span>
            )}
            <div className="text-[13.5px] font-semibold leading-tight truncate">{a.title}</div>
          </div>
          <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
            {name}{author?.department ? ` · ${author.department}` : ""} · {new Date(a.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
            {a.updated_at !== a.created_at && <span className="opacity-60"> · edited</span>}
          </div>
        </div>

        <div className="shrink-0 flex items-center gap-0.5">
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={onPin} title={a.pinned ? "Unpin" : "Pin"}>
            {a.pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
          </Button>
          {isMine && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon" variant="ghost" className="h-7 w-7"><MoreHorizontal className="w-3.5 h-3.5" /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-40">
                <DropdownMenuItem onSelect={onEdit}><Pencil className="w-3.5 h-3.5 mr-2" /> Edit</DropdownMenuItem>
                <DropdownMenuItem onSelect={onDelete} className="text-destructive">
                  <Trash2 className="w-3.5 h-3.5 mr-2" /> Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      {a.body && (
        <div className="text-[13px] leading-relaxed text-foreground/90 mt-2.5 whitespace-pre-wrap break-words">
          {a.body}
        </div>
      )}

      {a.attachments?.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-3">
          {a.attachments.map((att) => (
            <AttachmentChip key={att.path} att={att} />
          ))}
        </div>
      )}

      {a.due_date && (
        <div className={cn(
          "inline-flex items-center gap-1.5 text-[11px] mt-3 px-2 py-1 rounded-md border",
          dueSoon ? "text-destructive border-destructive/40 bg-destructive/5" : "text-muted-foreground",
        )}>
          <Calendar className="w-3 h-3" />
          Due {new Date(a.due_date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
        </div>
      )}
    </div>
  );
}

function AttachmentChip({ att }: { att: Attachment }) {
  const [loading, setLoading] = useState(false);
  const isImage = att.type.startsWith("image/");
  const open = async () => {
    setLoading(true);
    const { data, error } = await supabase.storage.from("announcements").createSignedUrl(att.path, 60 * 60);
    setLoading(false);
    if (error || !data) { toast.error("Could not open attachment"); return; }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };
  return (
    <button
      onClick={open}
      className="inline-flex items-center gap-1.5 text-[11.5px] px-2 py-1 rounded-md border bg-muted/40 hover:bg-muted transition-colors max-w-full"
      title={att.name}
    >
      {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : isImage ? <ImageIcon className="w-3 h-3" /> : <FileText className="w-3 h-3" />}
      <span className="truncate max-w-[220px]">{att.name}</span>
      <ExternalLink className="w-2.5 h-2.5 text-muted-foreground shrink-0" />
    </button>
  );
}

function AnnouncementEditor({
  open, onOpenChange, editing,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  editing: Announcement | null;
}) {
  const { user } = useAuth();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [pinned, setPinned] = useState(false);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setTitle(editing.title);
      setBody(editing.body ?? "");
      setDueDate(editing.due_date ? editing.due_date.slice(0, 10) : "");
      setPinned(editing.pinned);
      setAttachments(editing.attachments ?? []);
    } else {
      setTitle(""); setBody(""); setDueDate(""); setPinned(false); setAttachments([]);
    }
  }, [open, editing]);

  const uploadFiles = async (files: FileList | null) => {
    if (!files || !user) return;
    setUploading(true);
    try {
      const uploaded: Attachment[] = [];
      for (const f of Array.from(files)) {
        if (f.size > 25 * 1024 * 1024) { toast.error(`${f.name} is over 25 MB`); continue; }
        const path = `${user.id}/${Date.now()}-${f.name.replace(/[^\w.\-]+/g, "_")}`;
        const { error } = await supabase.storage.from("announcements").upload(path, f, { contentType: f.type });
        if (error) { toast.error(error.message); continue; }
        uploaded.push({ path, name: f.name, type: f.type || "application/octet-stream", size: f.size });
      }
      if (uploaded.length) setAttachments((a) => [...a, ...uploaded]);
    } finally {
      setUploading(false);
    }
  };

  const removeAttachment = async (att: Attachment) => {
    setAttachments((a) => a.filter((x) => x.path !== att.path));
    await supabase.storage.from("announcements").remove([att.path]).catch(() => {});
  };

  const save = async () => {
    if (!user) return;
    const t = title.trim();
    if (!t) { toast.error("Add a title"); return; }
    setSaving(true);
    try {
      const payload = {
        title: t,
        body: body.trim() || null,
        pinned,
        due_date: dueDate ? new Date(dueDate).toISOString() : null,
        attachments: attachments as unknown as any,
      };
      if (editing) {
        const { error } = await supabase.from("announcements").update(payload).eq("id", editing.id);
        if (error) throw error;
        toast.success("Announcement updated");
      } else {
        const { error } = await supabase.from("announcements").insert({ ...payload, created_by: user.id });
        if (error) throw error;
        toast.success("Announcement posted");
      }
      onOpenChange(false);
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-[14px]">{editing ? "Edit announcement" : "New announcement"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value.slice(0, 140))}
            placeholder="Title (e.g., DBMS mid-sem shifted to Friday)"
            className="h-9 text-[13.5px] font-medium"
          />
          <Textarea
            value={body}
            onChange={(e) => setBody(e.target.value.slice(0, 4000))}
            placeholder="Details, links, or context…"
            rows={5}
            className="text-[13px] resize-none"
          />
          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="text-[10.5px] uppercase tracking-wider text-muted-foreground mb-1">Due date</div>
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="h-8 text-[12.5px]" />
            </div>
            <label className="flex items-end gap-2 text-[12.5px] pb-2 cursor-pointer">
              <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} className="accent-primary" />
              Pin to top
            </label>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <div className="text-[10.5px] uppercase tracking-wider text-muted-foreground">Attachments</div>
              <button
                onClick={() => fileRef.current?.click()}
                className="text-[11.5px] text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
                disabled={uploading}
              >
                {uploading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Paperclip className="w-3 h-3" />}
                Add files
              </button>
              <input
                ref={fileRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => { void uploadFiles(e.target.files); e.target.value = ""; }}
              />
            </div>
            {attachments.length === 0 ? (
              <div className="text-[11.5px] text-muted-foreground border border-dashed rounded-md px-3 py-4 text-center">
                PDF, images, or docs · up to 25 MB each
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {attachments.map((att) => (
                  <div key={att.path} className="inline-flex items-center gap-1.5 text-[11.5px] pl-2 pr-1 py-1 rounded-md border bg-muted/40">
                    {att.type.startsWith("image/") ? <ImageIcon className="w-3 h-3" /> : <FileText className="w-3 h-3" />}
                    <span className="truncate max-w-[180px]">{att.name}</span>
                    <button onClick={() => removeAttachment(att)} className="text-muted-foreground hover:text-destructive p-0.5">
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button size="sm" onClick={save} disabled={saving || !title.trim()}>
              {saving ? "Saving…" : editing ? "Save changes" : "Post"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
