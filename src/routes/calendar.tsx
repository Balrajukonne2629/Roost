import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { CalendarDays, ChevronLeft, ChevronRight, Plus, Search, Pencil, Trash2, MapPin, Clock, Lock, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { useCalendar, EVENT_TYPES, eventTypeMeta, type CalendarEvent, type EventType, type EventVisibility, type NewEvent } from "@/lib/calendar";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";

export const Route = createFileRoute("/calendar")({
  head: () => ({ meta: [{ title: "Calendar · Roost" }] }),
  component: CalendarPage,
});

type ViewMode = "month" | "week" | "day" | "agenda";

function startOfWeek(d: Date) { const x = new Date(d); x.setHours(0,0,0,0); x.setDate(x.getDate() - x.getDay()); return x; }
function addDays(d: Date, n: number) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function sameDay(a: Date, b: Date) { return a.getFullYear()===b.getFullYear() && a.getMonth()===b.getMonth() && a.getDate()===b.getDate(); }

function CalendarPage() {
  const { events, eventsForDay, eventsInRange, remove } = useCalendar();
  const [view, setView] = useState<ViewMode>("month");
  const [cursor, setCursor] = useState(new Date());
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<EventType | "all">("all");
  const [editing, setEditing] = useState<{ event?: CalendarEvent; defaultDate?: Date } | null>(null);
  const [detail, setDetail] = useState<CalendarEvent | null>(null);
  const [confirmDel, setConfirmDel] = useState<CalendarEvent | null>(null);

  const filtered = useMemo(() => events.filter((e) => {
    if (typeFilter !== "all" && e.event_type !== typeFilter) return false;
    if (query && !`${e.title} ${e.description ?? ""} ${e.subject ?? ""}`.toLowerCase().includes(query.toLowerCase())) return false;
    return true;
  }), [events, typeFilter, query]);

  const filteredFor = (d: Date) => eventsForDay(d).filter((e) => filtered.includes(e));

  const goPrev = () => {
    const c = new Date(cursor);
    if (view === "month") c.setMonth(c.getMonth() - 1);
    else if (view === "week") c.setDate(c.getDate() - 7);
    else if (view === "day") c.setDate(c.getDate() - 1);
    else c.setMonth(c.getMonth() - 1);
    setCursor(c);
  };
  const goNext = () => {
    const c = new Date(cursor);
    if (view === "month") c.setMonth(c.getMonth() + 1);
    else if (view === "week") c.setDate(c.getDate() + 7);
    else if (view === "day") c.setDate(c.getDate() + 1);
    else c.setMonth(c.getMonth() + 1);
    setCursor(c);
  };

  const label = useMemo(() => {
    if (view === "day") return cursor.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
    if (view === "week") {
      const ws = startOfWeek(cursor); const we = addDays(ws, 6);
      return `${ws.toLocaleDateString(undefined, { month: "short", day: "numeric" })} — ${we.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;
    }
    return cursor.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  }, [view, cursor]);

  return (
    <div className="p-4 lg:p-6 max-w-[1400px] space-y-4">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Schedule</div>
          <h1 className="text-lg font-semibold tracking-tight mt-0.5 truncate">Calendar</h1>
        </div>
        <Button size="sm" onClick={() => setEditing({ defaultDate: new Date() })} className="h-8 gap-1.5 text-[12.5px] shrink-0">
          <Plus className="w-3.5 h-3.5" /> <span className="hidden sm:inline">New event</span>
        </Button>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-0.5 border rounded p-0.5 bg-card">
          {(["month","week","day","agenda"] as ViewMode[]).map((v) => (
            <button key={v}
              onClick={() => setView(v)}
              className={cn("px-2.5 py-1 text-[11.5px] rounded capitalize", view === v ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground")}
            >{v}</button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" className="h-7 w-7 p-0" onClick={goPrev}><ChevronLeft className="w-3.5 h-3.5" /></Button>
          <Button variant="outline" size="sm" className="h-7 px-2 text-[11.5px]" onClick={() => setCursor(new Date())}>Today</Button>
          <Button variant="outline" size="sm" className="h-7 w-7 p-0" onClick={goNext}><ChevronRight className="w-3.5 h-3.5" /></Button>
        </div>
        <div className="text-[12.5px] font-medium">{label}</div>
        <div className="ml-auto flex flex-wrap gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search events…" className="h-7 pl-8 text-[12.5px] w-[180px]" />
          </div>
          <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v as EventType | "all")}>
            <SelectTrigger className="h-7 w-[150px] text-[12px]"><SelectValue placeholder="Type" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {EVENT_TYPES.map((t) => <SelectItem key={t.id} value={t.id}>{t.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      {view === "month" && (
        <MonthView cursor={cursor} filteredFor={filteredFor} onPickDay={(d) => setEditing({ defaultDate: d })} onOpenEvent={setDetail} />
      )}
      {view === "week" && (
        <WeekView cursor={cursor} filteredFor={filteredFor} onPickDay={(d) => setEditing({ defaultDate: d })} onOpenEvent={setDetail} />
      )}
      {view === "day" && (
        <DayView day={cursor} events={filteredFor(cursor)} onPick={() => setEditing({ defaultDate: cursor })} onOpenEvent={setDetail} />
      )}
      {view === "agenda" && (
        <AgendaView
          events={eventsInRange(cursor, addDays(cursor, 60)).filter((e) => filtered.includes(e))}
          onOpenEvent={setDetail}
        />
      )}

      {editing && (
        <EventEditor
          event={editing.event}
          defaultDate={editing.defaultDate}
          onClose={() => setEditing(null)}
        />
      )}

      <EventDetail
        event={detail}
        onClose={() => setDetail(null)}
        onEdit={(e) => { setDetail(null); setEditing({ event: e }); }}
        onDelete={(e) => { setDetail(null); setConfirmDel(e); }}
      />

      <AlertDialog open={!!confirmDel} onOpenChange={(o) => !o && setConfirmDel(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this event?</AlertDialogTitle>
            <AlertDialogDescription>This action cannot be undone. Everyone with access will see the event disappear immediately.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={async () => { if (confirmDel) { await remove(confirmDel.id); toast.success("Event deleted"); } setConfirmDel(null); }}
            >Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function MonthView({ cursor, filteredFor, onPickDay, onOpenEvent }: {
  cursor: Date;
  filteredFor: (d: Date) => CalendarEvent[];
  onPickDay: (d: Date) => void;
  onOpenEvent: (e: CalendarEvent) => void;
}) {
  const monthStart = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const gridStart = startOfWeek(monthStart);
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const today = new Date();

  return (
    <div className="hive-card overflow-hidden">
      <div className="grid grid-cols-7 border-b bg-accent/30">
        {["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map((d) => (
          <div key={d} className="px-2 py-1.5 text-[10.5px] uppercase tracking-wider text-muted-foreground text-center">{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 grid-rows-6 min-h-[520px]">
        {days.map((d, i) => {
          const inMonth = d.getMonth() === cursor.getMonth();
          const isToday = sameDay(d, today);
          const dayEvents = filteredFor(d);
          return (
            <button
              key={i}
              onClick={() => onPickDay(d)}
              className={cn(
                "text-left border-r border-b p-1.5 min-h-[88px] hover:bg-accent/40 transition-colors flex flex-col gap-0.5",
                !inMonth && "bg-muted/30 text-muted-foreground",
                (i+1) % 7 === 0 && "border-r-0",
                i >= 35 && "border-b-0"
              )}
            >
              <div className={cn("text-[11px] font-medium tabular-nums w-5 h-5 grid place-items-center rounded-full", isToday && "bg-primary text-primary-foreground")}>{d.getDate()}</div>
              <div className="space-y-0.5 overflow-hidden">
                {dayEvents.slice(0, 3).map((e) => (
                  <div
                    key={e.id}
                    onClick={(ev) => { ev.stopPropagation(); onOpenEvent(e); }}
                    className="text-[10.5px] rounded px-1 py-0.5 truncate cursor-pointer"
                    style={{ backgroundColor: e.color + "22", color: e.color }}
                  >
                    {new Date(e.starts_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })} · {e.title}
                  </div>
                ))}
                {dayEvents.length > 3 && <div className="text-[10px] text-muted-foreground">+{dayEvents.length - 3} more</div>}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function WeekView({ cursor, filteredFor, onPickDay, onOpenEvent }: {
  cursor: Date;
  filteredFor: (d: Date) => CalendarEvent[];
  onPickDay: (d: Date) => void;
  onOpenEvent: (e: CalendarEvent) => void;
}) {
  const ws = startOfWeek(cursor);
  const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  const today = new Date();
  return (
    <div className="hive-card overflow-x-auto">
      <div className="grid grid-cols-7 min-w-[600px]">
        {days.map((d) => {
          const isToday = sameDay(d, today);
          const dayEvents = filteredFor(d);
          return (
            <div key={d.toISOString()} className="border-r last:border-r-0 min-h-[420px] flex flex-col">
              <button onClick={() => onPickDay(d)} className={cn("px-2 py-1.5 border-b text-left hover:bg-accent/40", isToday && "bg-primary/5")}>
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{d.toLocaleDateString(undefined, { weekday: "short" })}</div>
                <div className={cn("text-[13px] font-medium", isToday && "text-primary")}>{d.getDate()}</div>
              </button>
              <div className="flex-1 p-1.5 space-y-1">
                {dayEvents.map((e) => (
                  <button
                    key={e.id}
                    onClick={() => onOpenEvent(e)}
                    className="w-full text-left rounded px-1.5 py-1 text-[11px]"
                    style={{ backgroundColor: e.color + "22", color: e.color }}
                  >
                    <div className="font-medium truncate">{e.title}</div>
                    <div className="opacity-80">{new Date(e.starts_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</div>
                  </button>
                ))}
                {dayEvents.length === 0 && <div className="text-[11px] text-muted-foreground italic">—</div>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DayView({ day, events, onPick, onOpenEvent }: {
  day: Date; events: CalendarEvent[]; onPick: () => void; onOpenEvent: (e: CalendarEvent) => void;
}) {
  const sorted = [...events].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  return (
    <div className="hive-card p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="text-[13px] font-medium">{day.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</div>
        <Button size="sm" variant="outline" onClick={onPick} className="h-7 text-[11.5px] gap-1"><Plus className="w-3 h-3" />Event</Button>
      </div>
      {sorted.length === 0 ? (
        <div className="text-center py-10 text-[12.5px] text-muted-foreground">
          <CalendarDays className="w-5 h-5 mx-auto mb-2 opacity-40" />Nothing scheduled.
        </div>
      ) : (
        <ul className="space-y-1.5">
          {sorted.map((e) => (
            <li key={e.id}>
              <button onClick={() => onOpenEvent(e)} className="w-full flex items-start gap-3 rounded border p-2 hover:bg-accent/40 text-left">
                <span className="w-1 self-stretch rounded" style={{ backgroundColor: e.color }} />
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium truncate">{e.title}</div>
                  <div className="text-[11.5px] text-muted-foreground flex items-center gap-2 flex-wrap">
                    <Clock className="w-3 h-3" />
                    {new Date(e.starts_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                    {e.ends_at && <>– {new Date(e.ends_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</>}
                    <span className="rounded-full border px-1.5 py-[1px] text-[10px]" style={{ color: e.color, borderColor: e.color + "55" }}>{eventTypeMeta(e.event_type).label}</span>
                    {e.location && <span className="inline-flex items-center gap-0.5"><MapPin className="w-3 h-3" />{e.location}</span>}
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AgendaView({ events, onOpenEvent }: { events: CalendarEvent[]; onOpenEvent: (e: CalendarEvent) => void }) {
  const grouped = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const e of events) {
      const key = new Date(e.starts_at).toDateString();
      const arr = map.get(key) ?? []; arr.push(e); map.set(key, arr);
    }
    return Array.from(map.entries()).sort((a, b) => new Date(a[0]).getTime() - new Date(b[0]).getTime());
  }, [events]);
  return (
    <div className="hive-card p-4 space-y-3">
      {grouped.length === 0 ? (
        <div className="text-center py-10 text-[12.5px] text-muted-foreground">
          <CalendarDays className="w-5 h-5 mx-auto mb-2 opacity-40" />Nothing on the horizon.
        </div>
      ) : grouped.map(([day, list]) => (
        <div key={day}>
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground mb-1.5">{new Date(day).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}</div>
          <ul className="space-y-1">
            {list.map((e) => (
              <li key={e.id}>
                <button onClick={() => onOpenEvent(e)} className="w-full flex items-start gap-2.5 rounded border p-2 hover:bg-accent/40 text-left">
                  <span className="w-1 self-stretch rounded" style={{ backgroundColor: e.color }} />
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-medium truncate">{e.title}</div>
                    <div className="text-[11.5px] text-muted-foreground flex items-center gap-2 flex-wrap">
                      {new Date(e.starts_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                      <span className="rounded-full border px-1.5 py-[1px] text-[10px]" style={{ color: e.color, borderColor: e.color + "55" }}>{eventTypeMeta(e.event_type).label}</span>
                    </div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function EventDetail({ event, onClose, onEdit, onDelete }: {
  event: CalendarEvent | null; onClose: () => void; onEdit: (e: CalendarEvent) => void; onDelete: (e: CalendarEvent) => void;
}) {
  const { user } = useAuth();
  if (!event) return null;
  const canEdit = event.creator_id === user?.id;
  const meta = eventTypeMeta(event.event_type);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md w-[calc(100vw-1.5rem)] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-[14px] flex items-center gap-2">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: event.color }} />
            {event.title}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-2 text-[12.5px]">
          <div className="flex items-center gap-2 text-muted-foreground">
            <span className="rounded-full border px-1.5 py-[1px] text-[10px]" style={{ color: event.color, borderColor: event.color + "55" }}>{meta.label}</span>
            {event.visibility === "private" ? <span className="inline-flex items-center gap-0.5 text-[11px]"><Lock className="w-3 h-3" /> Private</span> : <span className="inline-flex items-center gap-0.5 text-[11px]"><Users className="w-3 h-3" /> Shared</span>}
          </div>
          <div className="flex items-center gap-1.5"><Clock className="w-3 h-3 text-muted-foreground" />
            {new Date(event.starts_at).toLocaleString()}
            {event.ends_at && <> — {new Date(event.ends_at).toLocaleString()}</>}
          </div>
          {event.subject && <div><span className="text-muted-foreground">Subject:</span> {event.subject}</div>}
          {event.location && <div className="flex items-center gap-1.5"><MapPin className="w-3 h-3 text-muted-foreground" />{event.location}</div>}
          {event.reminder_minutes != null && <div className="text-muted-foreground">Reminder {event.reminder_minutes} minutes before</div>}
          {event.description && <div className="whitespace-pre-wrap border-t pt-2 mt-2">{event.description}</div>}
        </div>
        <DialogFooter>
          {canEdit && (
            <>
              <Button variant="outline" onClick={() => onEdit(event)}><Pencil className="w-3.5 h-3.5 mr-1.5" />Edit</Button>
              <Button variant="destructive" onClick={() => onDelete(event)}><Trash2 className="w-3.5 h-3.5 mr-1.5" />Delete</Button>
            </>
          )}
          <Button onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function toLocalInput(iso?: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function EventEditor({ event, defaultDate, onClose }: { event?: CalendarEvent; defaultDate?: Date; onClose: () => void }) {
  const { create, update } = useCalendar();
  const base = defaultDate ?? new Date();
  const roundedStart = new Date(base); roundedStart.setMinutes(0, 0, 0);
  const roundedEnd = new Date(roundedStart.getTime() + 60*60*1000);

  const [title, setTitle] = useState(event?.title ?? "");
  const [description, setDescription] = useState(event?.description ?? "");
  const [eventType, setEventType] = useState<EventType>(event?.event_type ?? "personal");
  const [subject, setSubject] = useState(event?.subject ?? "");
  const [startsAt, setStartsAt] = useState(toLocalInput(event?.starts_at ?? roundedStart.toISOString()));
  const [endsAt, setEndsAt] = useState(toLocalInput(event?.ends_at ?? roundedEnd.toISOString()));
  const [color, setColor] = useState(event?.color ?? eventTypeMeta(eventType).color);
  const [location, setLocation] = useState(event?.location ?? "");
  const [reminder, setReminder] = useState<string>(event?.reminder_minutes != null ? String(event.reminder_minutes) : "");
  const [visibility, setVisibility] = useState<EventVisibility>(event?.visibility ?? "shared");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!title.trim()) { toast.error("Title is required"); return; }
    if (!startsAt) { toast.error("Start time required"); return; }
    setBusy(true);
    try {
      const payload: NewEvent = {
        title: title.trim(),
        description: description.trim() || null,
        event_type: eventType,
        subject: subject.trim() || null,
        starts_at: new Date(startsAt).toISOString(),
        ends_at: endsAt ? new Date(endsAt).toISOString() : null,
        color,
        location: location.trim() || null,
        reminder_minutes: reminder ? Number(reminder) : null,
        visibility,
      };
      if (event) {
        await update(event.id, payload);
        toast.success("Event updated");
      } else {
        await create(payload);
        toast.success("Event created");
      }
      onClose();
    } finally { setBusy(false); }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg w-[calc(100vw-1.5rem)] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-[14px]">{event ? "Edit event" : "New event"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Event title" autoFocus />
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description (optional)" rows={2} />
          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="text-[11px] text-muted-foreground mb-1">Type</div>
              <Select value={eventType} onValueChange={(v) => { setEventType(v as EventType); if (!event) setColor(eventTypeMeta(v as EventType).color); }}>
                <SelectTrigger className="h-8 text-[12.5px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {EVENT_TYPES.map((t) => <SelectItem key={t.id} value={t.id}>{t.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground mb-1">Visibility</div>
              <Select value={visibility} onValueChange={(v) => setVisibility(v as EventVisibility)}>
                <SelectTrigger className="h-8 text-[12.5px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="shared">Shared with team</SelectItem>
                  <SelectItem value="private">Private (only me)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground mb-1">Starts</div>
              <Input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className="h-8 text-[12.5px]" />
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground mb-1">Ends</div>
              <Input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className="h-8 text-[12.5px]" />
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground mb-1">Subject</div>
              <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Optional" className="h-8 text-[12.5px]" />
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground mb-1">Location</div>
              <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Optional" className="h-8 text-[12.5px]" />
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground mb-1">Color</div>
              <div className="flex items-center gap-1">
                <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-8 w-10 rounded border bg-transparent" />
                <Input value={color} onChange={(e) => setColor(e.target.value)} className="h-8 text-[12.5px]" />
              </div>
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground mb-1">Reminder (min)</div>
              <Input type="number" min={0} value={reminder} onChange={(e) => setReminder(e.target.value)} placeholder="e.g. 15" className="h-8 text-[12.5px]" />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={busy}>{event ? "Save" : "Create"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
