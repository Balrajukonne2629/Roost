import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { motion } from "framer-motion";
import { toast } from "sonner";
import {
  CheckSquare, FolderKanban, BookOpen, Megaphone, Link2, Github, Youtube,
  FileText, StickyNote, Sparkles, X, Calendar,
} from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Drawer, DrawerContent } from "@/components/ui/drawer";
import { useIsMobile } from "@/hooks/use-mobile";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { type QuickAddKind, type Priority, type ResourceKind } from "@/lib/hive-store";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useProjects } from "@/lib/projects";
import { useVault, detectKindFromUrl, type VaultKind } from "@/lib/vault";
import { useCalendar, EVENT_TYPES, type EventType } from "@/lib/calendar";
import { INDEX_TO_WEEKDAY, WEEKDAYS, type WeekDay, type RecurrenceFrequency } from "@/lib/calendar/recurrence";

const kinds: { id: QuickAddKind; label: string; icon: typeof CheckSquare; hint: string; placeholder: string }[] = [
  { id: "task",         label: "Task",         icon: CheckSquare,  hint: "Something to get done", placeholder: "Finish DSA — Segment Trees…" },
  { id: "project",      label: "Project",      icon: FolderKanban, hint: "A shared piece of work", placeholder: "ML Mini Project — Sentiment classifier" },
  { id: "event",        label: "Event",        icon: Calendar,     hint: "Schedule an event",    placeholder: "DSA Lab Exam, Team Sync…" },
  { id: "resource",     label: "Resource",     icon: BookOpen,     hint: "Note, link, or file",    placeholder: "Striver's SDE Sheet" },
  { id: "announcement", label: "Announcement", icon: Megaphone,    hint: "Tell the team",          placeholder: "DBMS mid-sem shifted to Friday" },
];

const baseSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(140, "Keep the title under 140 characters"),
  notes: z.string().trim().max(2000, "Notes must be under 2000 characters").optional(),
});
const urlOrEmpty = z
  .string()
  .trim()
  .max(500, "URL is too long")
  .refine((v) => v === "" || /^https?:\/\/\S+$/i.test(v), "Enter a valid https:// URL")
  .optional();

const RESOURCE_FOLDERS = ["DSA", "Machine Learning", "OS", "DBMS", "GATE", "Placement", "Projects", "Research", "Hackathons", "Notes"];

export function QuickAddDialog() {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<QuickAddKind>("task");
  const isMobile = useIsMobile();

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as { kind?: QuickAddKind } | undefined;
      if (detail?.kind) setKind(detail.kind);
      setOpen(true);
    };
    window.addEventListener("hive:quick-add", handler);
    const kbd = (ev: KeyboardEvent) => {
      if ((ev.metaKey || ev.ctrlKey) && (ev.key === "n" || ev.key === "N")) {
        ev.preventDefault();
        setOpen(true);
      }
    };
    document.addEventListener("keydown", kbd);
    return () => {
      window.removeEventListener("hive:quick-add", handler);
      document.removeEventListener("keydown", kbd);
    };
  }, []);

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerContent className="max-h-[90vh] flex flex-col p-0">
          <QuickAddBody kind={kind} setKind={setKind} onClose={() => setOpen(false)} isMobile={true} />
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="p-0 gap-0 max-w-xl w-[calc(100vw-1.5rem)] max-h-[90vh] overflow-y-auto">
        <QuickAddBody kind={kind} setKind={setKind} onClose={() => setOpen(false)} isMobile={false} />
      </DialogContent>
    </Dialog>
  );
}

function QuickAddBody({
  kind, setKind, onClose, isMobile,
}: { kind: QuickAddKind; setKind: (k: QuickAddKind) => void; onClose: () => void; isMobile?: boolean }) {
  const { user } = useAuth();
  const { createProject } = useProjects();
  const { addLink: addVaultLink } = useVault();
  const { create: createCalendarEvent } = useCalendar();

  // Unified fields — the dialog reuses one input across kinds and only reveals
  // the extras that matter for the selected type.
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [dueDate, setDueDate] = useState<string>("");
  const [priority, setPriority] = useState<Priority>("medium");
  const [scope, setScope] = useState<"personal" | "group">("personal");
  const [eventType, setEventType] = useState<EventType>("study");
  const [eventSubject, setEventSubject] = useState("");
  const [eventRepeat, setEventRepeat] = useState<string>("none");
  const [eventCustomInterval, setEventCustomInterval] = useState<number>(1);
  const [eventCustomUnit, setEventCustomUnit] = useState<RecurrenceFrequency>("weekly");
  const [eventSelectedDays, setEventSelectedDays] = useState<WeekDay[]>([
    INDEX_TO_WEEKDAY[new Date().getDay()],
  ]);
  const [eventEndType, setEventEndType] = useState<"never" | "until_date" | "after_count">("never");
  const [eventEndDate, setEventEndDate] = useState<string>("");
  const [eventOccurrenceCount, setEventOccurrenceCount] = useState<string>("10");

  const [pinned, setPinned] = useState(false);
  const [resourceKind, setResourceKind] = useState<ResourceKind>("note");
  const [url, setUrl] = useState("");
  const [folder, setFolder] = useState("Notes");

  const activeKind = useMemo(() => kinds.find(k => k.id === kind)!, [kind]);

  const toggleEventDay = (day: WeekDay) => {
    setEventSelectedDays((prev) =>
      prev.includes(day)
        ? (prev.length > 1 ? prev.filter((d) => d !== day) : prev)
        : [...prev, day]
    );
  };

  const reset = () => {
    setTitle(""); setNotes(""); setDueDate(""); setPriority("medium");
    setScope("personal"); setEventType("study"); setEventSubject(""); setEventRepeat("none");
    setEventCustomInterval(1); setEventCustomUnit("weekly");
    setEventSelectedDays([INDEX_TO_WEEKDAY[new Date().getDay()]]);
    setEventEndType("never"); setEventEndDate(""); setEventOccurrenceCount("10");
    setPinned(false); setResourceKind("note"); setUrl(""); setFolder("Notes");
  };

  const submit = async () => {
    const parsed = baseSchema.safeParse({ title, notes: notes || undefined });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Please check the form");
      return;
    }
    const { title: t, notes: n } = parsed.data;

    if (kind === "task") {
      if (!user) { toast.error("Sign in to create tasks"); return; }
      const { error } = await supabase.from("todos").insert({
        creator_id: user.id, scope, title: t, notes: n ?? null, priority,
        due_date: dueDate ? new Date(dueDate).toISOString() : null,
      });
      if (error) { toast.error(error.message); return; }
      toast.success("Task created", { description: t });
    } else if (kind === "project") {
      if (!user) { toast.error("Sign in to create projects"); return; }
      const p = await createProject({
        title: t,
        notes: n ?? null,
        due_date: dueDate ? new Date(dueDate).toISOString() : null,
      });
      if (!p) return;
      toast.success("Project created", { description: t });
    } else if (kind === "event") {
      if (!user) { toast.error("Sign in to schedule events"); return; }
      const startsAt = dueDate ? new Date(dueDate).toISOString() : new Date().toISOString();
      let recurrenceRule: RecurrenceFrequency | null = null;
      let recurrenceInterval: number = 1;
      let recurrenceDays: WeekDay[] = [];
      let recurrenceEndDate: string | null = null;
      let recurrenceCount: number | null = null;

      if (eventRepeat === "daily") {
        recurrenceRule = "daily";
      } else if (eventRepeat === "weekdays") {
        recurrenceRule = "weekdays";
      } else if (eventRepeat === "weekly") {
        recurrenceRule = "weekly";
        recurrenceDays = [INDEX_TO_WEEKDAY[new Date(startsAt).getDay()]];
      } else if (eventRepeat === "monthly") {
        recurrenceRule = "monthly";
      } else if (eventRepeat === "yearly") {
        recurrenceRule = "yearly";
      } else if (eventRepeat === "custom") {
        recurrenceRule = eventCustomUnit;
        recurrenceInterval = Math.max(1, eventCustomInterval || 1);
        recurrenceDays = eventCustomUnit === "weekly" ? (eventSelectedDays.length > 0 ? eventSelectedDays : [INDEX_TO_WEEKDAY[new Date(startsAt).getDay()]]) : [];
        if (eventEndType === "until_date" && eventEndDate) {
          recurrenceEndDate = new Date(eventEndDate + "T23:59:59.999Z").toISOString();
        } else if (eventEndType === "after_count" && eventOccurrenceCount) {
          recurrenceCount = Math.max(1, parseInt(eventOccurrenceCount, 10) || 1);
        }
      }

      const ev = await createCalendarEvent({
        title: t,
        description: n ?? null,
        event_type: eventType,
        subject: eventSubject.trim() || null,
        starts_at: startsAt,
        ends_at: null,
        color: EVENT_TYPES.find((x) => x.id === eventType)?.color || "#3b82f6",
        location: null,
        reminder_minutes: 15,
        visibility: scope === "personal" ? "private" : "shared",
        recurrence_rule: recurrenceRule,
        recurrence_interval: recurrenceInterval,
        recurrence_days: recurrenceDays,
        recurrence_end_date: recurrenceEndDate,
        recurrence_count: recurrenceCount,
        recurrence_exceptions: [],
      });
      if (!ev) return;
      toast.success(recurrenceRule ? "Recurring series scheduled" : "Event scheduled", { description: t });
    } else if (kind === "resource") {
      if (!user) { toast.error("Sign in to add resources"); return; }
      const urlCheck = urlOrEmpty.safeParse(url);
      if (!urlCheck.success) { toast.error(urlCheck.error.issues[0]?.message ?? "Invalid URL"); return; }
      if (resourceKind !== "note" && resourceKind !== "file" && !url.trim()) {
        toast.error("Add the link URL"); return;
      }
      try {
        const targetKind: VaultKind = resourceKind === "note" ? "note" : detectKindFromUrl(url.trim());
        await addVaultLink({
          title: t,
          url: url.trim() || "",
          folder: folder || "Notes",
          kind: targetKind,
          tags: [],
        });
        toast.success("Resource added", { description: t });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to add resource");
        return;
      }
    } else {
      if (!user) { toast.error("Sign in to post announcements"); return; }
      const { error } = await supabase.from("announcements").insert({
        created_by: user.id,
        title: t,
        body: n ?? null,
        pinned,
        due_date: dueDate ? new Date(dueDate).toISOString() : null,
      });
      if (error) { toast.error(error.message); return; }
      toast.success("Announcement posted", { description: t });
    }
    reset();
    onClose();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); submit(); }
    if (e.key === "Escape") onClose();
  };

  return (
    <div onKeyDown={onKeyDown} className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 h-11 border-b shrink-0">
        <Sparkles className="w-3.5 h-3.5 text-primary" />
        <span className="text-[13px] font-semibold">Quick add</span>
        {!isMobile && (
          <kbd className="ml-auto text-[10px] text-muted-foreground border rounded px-1 py-0.5">⌘N</kbd>
        )}
        <button onClick={onClose} className={cn("text-muted-foreground hover:text-foreground p-1 rounded", isMobile && "ml-auto")}>
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Kind switcher */}
      <div className="flex items-center gap-1 px-3 pt-3 overflow-x-auto scrollbar-none">
        {kinds.map(k => {
          const Icon = k.icon;
          const active = k.id === kind;
          return (
            <button
              key={k.id}
              onClick={() => setKind(k.id)}
              className={cn(
                "relative flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[12px] transition-colors shrink-0",
                active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {active && (
                <motion.span
                  layoutId="quick-add-active"
                  className="absolute inset-0 rounded-md bg-muted border"
                  transition={{ type: "spring", stiffness: 400, damping: 32 }}
                />
              )}
              <Icon className="w-3.5 h-3.5 relative" />
              <span className="relative">{k.label}</span>
            </button>
          );
        })}
      </div>

      {/* Body */}
      <div className="p-4 space-y-3 flex-1 overflow-y-auto overscroll-contain">
        <div>
          <Input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value.slice(0, 140))}
            placeholder={activeKind.placeholder}
            className="h-10 text-[14px] font-medium border-0 shadow-none focus-visible:ring-0 px-0"
          />
          <div className="text-[11px] text-muted-foreground">{activeKind.hint} · {140 - title.length} left</div>
        </div>

        {/* Kind-specific extras */}
        {kind === "task" && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <FieldSelect label="Priority" value={priority} onChange={(v) => setPriority(v as Priority)}
              options={[["low","Low"],["medium","Medium"],["high","High"]]} />
            <FieldSelect label="Visibility" value={scope} onChange={(v) => setScope(v as "personal" | "group")}
              options={[["personal","Personal"],["group","Group"]]} />
            <FieldDate label="Due" value={dueDate} onChange={setDueDate} />
          </div>
        )}

        {kind === "project" && (
          <div className="grid grid-cols-2 gap-2">
            <FieldDate label="Deadline" value={dueDate} onChange={setDueDate} />
            <div className="flex items-end text-[11px] text-muted-foreground pb-2">Members can be added from the project page.</div>
          </div>
        )}

        {kind === "event" && (
          <div className="space-y-2">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <FieldSelect
                label="Event Type"
                value={eventType}
                onChange={(v) => setEventType(v as EventType)}
                options={EVENT_TYPES.map((t) => [t.id, t.label] as [string, string])}
              />
              <FieldSelect
                label="Visibility"
                value={scope}
                onChange={(v) => setScope(v as "personal" | "group")}
                options={[["personal", "Private (Me only)"], ["group", "Shared (Team)"]]}
              />
              <FieldDate label="Event Date" value={dueDate} onChange={setDueDate} />
              <FieldSelect
                label="Repeat"
                value={eventRepeat}
                onChange={setEventRepeat}
                options={[
                  ["none", "Does not repeat"],
                  ["daily", "Every day"],
                  ["weekdays", "Every weekday"],
                  ["weekly", "Every week"],
                  ["monthly", "Every month"],
                  ["yearly", "Every year"],
                  ["custom", "Custom…"],
                ]}
              />
            </div>

            {/* Custom Repeat Configuration */}
            {eventRepeat === "custom" && (
              <div className="space-y-2.5 p-2.5 rounded-lg border bg-muted/20 text-[12px]">
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground text-[11.5px] shrink-0">Repeat every</span>
                  <Input
                    type="number"
                    min={1}
                    max={99}
                    value={eventCustomInterval}
                    onChange={(e) => setEventCustomInterval(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="h-8 w-16 text-[12.5px] bg-background"
                  />
                  <Select value={eventCustomUnit} onValueChange={(v) => setEventCustomUnit(v as RecurrenceFrequency)}>
                    <SelectTrigger className="h-8 text-[12.5px] bg-background flex-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="daily">Day(s)</SelectItem>
                      <SelectItem value="weekly">Week(s)</SelectItem>
                      <SelectItem value="monthly">Month(s)</SelectItem>
                      <SelectItem value="yearly">Year(s)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {eventCustomUnit === "weekly" && (
                  <div className="space-y-1">
                    <div className="text-[11px] text-muted-foreground">Repeat on</div>
                    <div className="flex items-center gap-1">
                      {WEEKDAYS.map((w) => {
                        const isSel = eventSelectedDays.includes(w.id);
                        return (
                          <button
                            key={w.id}
                            type="button"
                            onClick={() => toggleEventDay(w.id)}
                            className={cn(
                              "flex-1 h-7 rounded text-[11px] font-medium transition-colors border",
                              isSel
                                ? "bg-primary text-primary-foreground border-primary"
                                : "bg-background text-muted-foreground border-input hover:bg-muted"
                            )}
                          >
                            {w.short[0]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* End condition */}
                <div className="space-y-1.5 pt-1 border-t">
                  <div className="text-[11px] text-muted-foreground">Ends</div>
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="quickAddEndType"
                        value="never"
                        checked={eventEndType === "never"}
                        onChange={() => setEventEndType("never")}
                        className="accent-primary"
                      />
                      <span>Never</span>
                    </label>

                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-2 cursor-pointer shrink-0">
                        <input
                          type="radio"
                          name="quickAddEndType"
                          value="until_date"
                          checked={eventEndType === "until_date"}
                          onChange={() => setEventEndType("until_date")}
                          className="accent-primary"
                        />
                        <span>On date</span>
                      </label>
                      {eventEndType === "until_date" && (
                        <Input
                          type="date"
                          value={eventEndDate}
                          onChange={(e) => setEventEndDate(e.target.value)}
                          className="h-7 text-[12px] bg-background flex-1"
                        />
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-2 cursor-pointer shrink-0">
                        <input
                          type="radio"
                          name="quickAddEndType"
                          value="after_count"
                          checked={eventEndType === "after_count"}
                          onChange={() => setEventEndType("after_count")}
                          className="accent-primary"
                        />
                        <span>After</span>
                      </label>
                      {eventEndType === "after_count" && (
                        <div className="flex items-center gap-1">
                          <Input
                            type="number"
                            min={1}
                            max={999}
                            value={eventOccurrenceCount}
                            onChange={(e) => setEventOccurrenceCount(e.target.value)}
                            className="h-7 w-16 text-[12px] bg-background"
                          />
                          <span className="text-[11.5px] text-muted-foreground">occurrences</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Subject / Tag (Optional)</div>
              <Input
                value={eventSubject}
                onChange={(e) => setEventSubject(e.target.value)}
                placeholder="e.g. Machine Learning, Operating Systems"
                className="h-8 text-[12.5px]"
              />
            </div>
          </div>
        )}

        {kind === "resource" && (
          <div className="space-y-2">
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
              {([
                ["note",    "Note",    StickyNote],
                ["file",    "File",    FileText],
                ["drive",   "Drive",   Link2],
                ["github",  "GitHub",  Github],
                ["youtube", "YouTube", Youtube],
              ] as const).map(([id, label, Icon]) => (
                <button
                  key={id}
                  onClick={() => setResourceKind(id)}
                  className={cn(
                    "flex flex-col items-center gap-1 py-2 rounded-md border text-[11px] transition-colors",
                    resourceKind === id ? "bg-muted border-primary/40 text-foreground" : "text-muted-foreground hover:bg-muted/50",
                  )}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>
            {resourceKind !== "note" && (
              <Input
                value={url}
                onChange={(e) => setUrl(e.target.value.slice(0, 500))}
                placeholder={
                  resourceKind === "github" ? "https://github.com/…" :
                  resourceKind === "youtube" ? "https://youtube.com/…" :
                  resourceKind === "drive" ? "https://drive.google.com/…" :
                  "https://…"
                }
                className="h-8 text-[12.5px]"
              />
            )}
            <FieldSelect label="Folder" value={folder} onChange={setFolder}
              options={RESOURCE_FOLDERS.map(f => [f, f] as [string, string])} />
          </div>
        )}

        {kind === "announcement" && (
          <div className="grid grid-cols-2 gap-2">
            <FieldDate label="Due date" value={dueDate} onChange={setDueDate} />
            <label className="flex items-end gap-2 text-[12px] pb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={pinned}
                onChange={(e) => setPinned(e.target.checked)}
                className="accent-primary"
              />
              Pin to top
            </label>
          </div>
        )}

        <Textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value.slice(0, 2000))}
          placeholder="Add details (optional)"
          rows={3}
          className="text-[12.5px] resize-none"
        />
      </div>

      {/* Footer */}
      <div className="flex items-center gap-2 px-4 py-3 border-t bg-background sm:bg-muted/30 shrink-0">
        {!isMobile && (
          <span className="text-[11px] text-muted-foreground">
            <kbd className="border rounded px-1 py-0.5">⌘</kbd> + <kbd className="border rounded px-1 py-0.5">↵</kbd> to save
          </span>
        )}
        <div className={cn("flex gap-2", isMobile ? "w-full" : "ml-auto")}>
          <Button
            variant="outline"
            size={isMobile ? "default" : "sm"}
            onClick={onClose}
            className={cn(isMobile ? "flex-1 h-9 text-[13px]" : "h-7 text-[12px]")}
          >
            Cancel
          </Button>
          <Button
            size={isMobile ? "default" : "sm"}
            onClick={submit}
            disabled={!title.trim()}
            className={cn(isMobile ? "flex-1 h-9 text-[13px]" : "h-7 text-[12px]")}
          >
            Create {activeKind.label.toLowerCase()}
          </Button>
        </div>
      </div>
    </div>
  );
}

function FieldSelect({
  label, value, onChange, options,
}: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">{label}</div>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="h-8 text-[12.5px]"><SelectValue /></SelectTrigger>
        <SelectContent>
          {options.map(([v, l]) => <SelectItem key={v} value={v} className="text-[12.5px]">{l}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

function FieldDate({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">{label}</div>
      <Input type="date" value={value} onChange={(e) => onChange(e.target.value)} className="h-8 text-[12.5px]" />
    </div>
  );
}
