import { createFileRoute, Link } from "@tanstack/react-router";
import { Lock, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { useAuth } from "@/hooks/use-auth";
import { useCalendar } from "@/hooks/use-calendar";
import { useNotifications } from "@/hooks/use-notifications";
import { useProfile } from "@/hooks/use-profile";
import { useTeam } from "@/hooks/use-team";
import {
  addDaysUtc,
  buildMonthGrid,
  buildWeekDays,
  type CalendarView,
  getDaySegments,
  getViewWindow,
  getZonedParts,
  layoutOverlappingSegments,
} from "@/lib/calendar-layout";
import { DEFAULT_REMINDER_MINUTES, planCalendarReminders } from "@/lib/calendar-reminders";
import { expandRecurringEvents, type RecurrenceFrequency } from "@/lib/recurrence";
import { syncCalendarReminders } from "@/lib/reminder-runner";

export const Route = createFileRoute("/calendar")({
  component: CalendarPage,
});

const HOUR_PX = 36;
const HOURS = Array.from({ length: 24 }, (_, i) => i);

function getDefaultView(): CalendarView {
  if (typeof window !== "undefined" && window.matchMedia("(min-width: 768px)").matches) {
    return "month";
  }
  return "day";
}

function CalendarPage() {
  const { user } = useAuth();
  const { team } = useTeam(user?.id, user?.email);
  const { profile } = useProfile(user?.id);
  const { preferences } = useNotifications(user?.id);
  const timeZone = profile?.timezone || "UTC";

  const [view, setView] = useState<CalendarView>(getDefaultView);
  const [anchor, setAnchor] = useState<Date>(() => new Date());

  const viewWindow = useMemo(() => getViewWindow(view, anchor, timeZone), [view, anchor, timeZone]);
  const { events, createEvent, skipOccurrence, deleteEvent } = useCalendar(
    team?.id,
    user?.id,
    viewWindow
  );

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [visibility, setVisibility] = useState<"personal" | "team">("team");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [location, setLocation] = useState("");
  const [reminderMin, setReminderMin] = useState(String(DEFAULT_REMINDER_MINUTES));
  const [recurrence, setRecurrence] = useState<RecurrenceFrequency | "none">("none");

  const occurrences = useMemo(
    () => expandRecurringEvents(events, viewWindow.start, viewWindow.end, timeZone),
    [events, viewWindow, timeZone]
  );

  // Sync next 7 days of local reminders on load, edit/create, or delete
  useEffect(() => {
    if (!user || !team) return;
    const now = Date.now();
    const sevenDaysOccs = expandRecurringEvents(
      events,
      new Date(now),
      new Date(now + 7 * 86_400_000),
      timeZone
    );
    const planned = planCalendarReminders(sevenDaysOccs, preferences, now);
    void syncCalendarReminders(planned);
  }, [events, preferences, team, timeZone, user]);

  const anchorParts = useMemo(() => getZonedParts(anchor, timeZone), [anchor, timeZone]);
  const monthCells = useMemo(() => buildMonthGrid(anchor, timeZone), [anchor, timeZone]);
  const weekDays = useMemo(() => buildWeekDays(anchor, timeZone), [anchor, timeZone]);

  const occsByDate = useMemo(() => {
    const map = new Map<string, typeof occurrences>();
    for (const occ of occurrences) {
      const segs = getDaySegments([occ], occ.occurrence_date, timeZone);
      const key = segs[0]?.occurrence.occurrence_date ?? occ.occurrence_date;
      const list = map.get(key) ?? [];
      list.push(occ);
      map.set(key, list);
    }
    return map;
  }, [occurrences, timeZone]);

  if (!user || !team) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-border bg-card p-5">
        <p className="text-sm text-muted-foreground">Sign in and join a team to use the calendar.</p>
        <Button asChild className="mt-3">
          <Link to={!user ? "/auth" : "/onboarding"}>{!user ? "Sign in" : "Onboarding"}</Link>
        </Button>
      </div>
    );
  }

  function stepAnchor(dir: -1 | 1) {
    if (view === "day") setAnchor((d) => addDaysUtc(d, dir));
    else if (view === "week") setAnchor((d) => addDaysUtc(d, dir * 7));
    else setAnchor((d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + dir, 15, 12)));
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await createEvent({
        title,
        visibility,
        eventType: "study_group",
        startsAt,
        endsAt: endsAt || null,
        location,
        reminderMinutes: Math.max(0, Number(reminderMin) || 0),
        recurrenceRule: recurrence === "none" ? null : recurrence,
      });
      toast.success("Event created");
      setTitle("");
      setEndsAt("");
      setLocation("");
      setOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create event");
    }
  }

  function renderTimeGrid(days: Array<{ dateKey: string; label: string }>) {
    return (
      <div className="overflow-y-auto rounded-xl border border-border bg-card" style={{ maxHeight: "520px" }}>
        <div
          className="grid border-b border-border bg-muted/40 text-xs font-medium"
          style={{ gridTemplateColumns: `40px repeat(${days.length}, minmax(0, 1fr))` }}
        >
          <div className="p-1.5 text-center text-muted-foreground">{timeZone.split("/").pop()}</div>
          {days.map((d) => (
            <div key={d.dateKey} className="truncate border-l border-border p-1.5 text-center">
              {d.label}
            </div>
          ))}
        </div>
        <div
          className="relative grid"
          style={{
            gridTemplateColumns: `40px repeat(${days.length}, minmax(0, 1fr))`,
            height: `${24 * HOUR_PX}px`,
          }}
        >
          <div className="relative">
            {HOURS.map((h) => (
              <div
                key={h}
                className="border-b border-border/50 pr-1 text-right text-[10px] text-muted-foreground"
                style={{ height: `${HOUR_PX}px` }}
              >
                {String(h).padStart(2, "0")}
              </div>
            ))}
          </div>
          {days.map((d) => {
            const placed = layoutOverlappingSegments(getDaySegments(occurrences, d.dateKey, timeZone));
            return (
              <div key={d.dateKey} className="relative border-l border-border">
                {HOURS.map((h) => (
                  <div key={h} className="border-b border-border/40" style={{ height: `${HOUR_PX}px` }} />
                ))}
                {placed.map((seg) => {
                  const isTeam = seg.occurrence.event.visibility === "team";
                  const top = (seg.startMin / 60) * HOUR_PX;
                  const height = Math.max(20, ((seg.endMin - seg.startMin) / 60) * HOUR_PX);
                  const leftPct = (seg.col / seg.totalCols) * 100;
                  const widthPct = (1 / seg.totalCols) * 100;
                  return (
                    <div
                      key={`${seg.occurrence.id}-${d.dateKey}-${seg.startMin}`}
                      title={`${seg.occurrence.event.title} (${seg.occurrence.event.visibility})`}
                      className={`absolute overflow-hidden rounded border px-1 py-0.5 text-[11px] leading-tight ${
                        isTeam
                          ? "border-primary bg-primary/15 text-foreground"
                          : "border-muted-foreground/50 bg-secondary text-secondary-foreground"
                      }`}
                      style={{
                        top: `${top}px`,
                        height: `${height}px`,
                        left: `${leftPct}%`,
                        width: `${widthPct}%`,
                      }}
                    >
                      <div className="flex items-center gap-1 font-medium">
                        {isTeam ? <Users className="size-3 shrink-0" /> : <Lock className="size-3 shrink-0" />}
                        <span className="truncate">{seg.occurrence.event.title}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const headerTitle = new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    year: "numeric",
    ...(view === "day" ? { day: "numeric" } : {}),
  }).format(anchor);

  const dayOccurrences = occurrences.filter(
    (occ) => getDaySegments([occ], anchorParts.dateKey, timeZone).length > 0
  );

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="outline" onClick={() => stepAnchor(-1)}>
            Prev
          </Button>
          <Button size="sm" variant="outline" onClick={() => setAnchor(new Date())}>
            Today
          </Button>
          <Button size="sm" variant="outline" onClick={() => stepAnchor(1)}>
            Next
          </Button>
          <h1 className="ml-1 text-base font-semibold sm:text-lg">{headerTitle}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(["month", "week", "day"] as const).map((v) => (
            <Button
              key={v}
              size="sm"
              variant={view === v ? "default" : "outline"}
              onClick={() => setView(v)}
            >
              {v[0].toUpperCase() + v.slice(1)}
            </Button>
          ))}
          <Button size="sm" onClick={() => setOpen(true)}>
            New event
          </Button>
        </div>
      </div>

      {view === "month" && (
        <div className="rounded-xl border border-border bg-card p-2">
          <div className="grid grid-cols-7 pb-1 text-center text-xs font-medium text-muted-foreground">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {monthCells.map((cell) => {
              const dayEvents = occsByDate.get(cell.dateKey) ?? [];
              const hasTeam = dayEvents.some((e) => e.event.visibility === "team");
              const hasPersonal = dayEvents.some((e) => e.event.visibility === "personal");
              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => {
                    setAnchor(cell.date);
                    setView("day");
                  }}
                  className={`flex min-h-14 flex-col items-start justify-between rounded-lg border p-1.5 text-left text-xs transition hover:bg-accent ${
                    cell.inMonth ? "border-border bg-background" : "border-transparent opacity-50"
                  } ${cell.dateKey === anchorParts.dateKey ? "ring-1 ring-primary" : ""}`}
                >
                  <span className="font-medium">{cell.dayNum}</span>
                  {dayEvents.length > 0 && (
                    <span className="flex items-center gap-1 text-[10px]">
                      {hasTeam && <span className="h-1.5 w-1.5 rounded-full bg-primary" />}
                      {hasPersonal && (
                        <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground" />
                      )}
                      <span>{dayEvents.length}</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {view === "week" && renderTimeGrid(weekDays)}
      {view === "day" &&
        renderTimeGrid([{ dateKey: anchorParts.dateKey, label: anchorParts.dateKey }])}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-muted-foreground">
          {view === "day" ? `Events on ${anchorParts.dateKey}` : "Events in view"} (
          {(view === "day" ? dayOccurrences : occurrences).length})
        </h2>
        {(view === "day" ? dayOccurrences : occurrences).length === 0 ? (
          <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
            No events in this window.
          </p>
        ) : (
          (view === "day" ? dayOccurrences : occurrences).map((occ) => {
            const isTeam = occ.event.visibility === "team";
            return (
              <div
                key={occ.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-sm ${
                  isTeam ? "border-primary/40 bg-primary/5" : "border-border bg-card"
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 font-medium">
                    {isTeam ? <Users className="size-3.5" /> : <Lock className="size-3.5" />}
                    <span>{occ.event.title}</span>
                    <Badge variant={isTeam ? "default" : "secondary"}>
                      {isTeam ? "Team" : "Personal"}
                    </Badge>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {occ.occurrence_date} ·{" "}
                    {new Date(occ.starts_at).toLocaleTimeString([], {
                      timeZone,
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                    {occ.event.location ? ` · ${occ.event.location}` : ""}
                  </div>
                </div>
                <div className="flex gap-1.5">
                  {occ.is_occurrence && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void skipOccurrence({
                          eventId: occ.parent_event_id,
                          dateKey: occ.occurrence_date,
                        })
                          .then(() => toast.success("Occurrence removed"))
                          .catch((e) => toast.error(e.message))
                      }
                    >
                      Skip date
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() =>
                      void deleteEvent(occ.parent_event_id)
                        .then(() => toast.success("Event deleted"))
                        .catch((e) => toast.error(e.message))
                    }
                  >
                    Delete
                  </Button>
                </div>
              </div>
            );
          })
        )}
      </section>

      <ResponsiveSheet
        open={open}
        onOpenChange={setOpen}
        title="New calendar event"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="cal-form">
              Save
            </Button>
          </div>
        }
      >
        <form id="cal-form" onSubmit={handleCreate} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="c-title">Title</Label>
            <Input id="c-title" required value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="c-start">Starts at</Label>
              <Input
                id="c-start"
                type="datetime-local"
                required
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="c-end">Ends at (optional)</Label>
              <Input
                id="c-end"
                type="datetime-local"
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="c-loc">Location</Label>
              <Input id="c-loc" value={location} onChange={(e) => setLocation(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="c-rem">Reminder (min)</Label>
              <Input
                id="c-rem"
                type="number"
                min="0"
                max="1440"
                value={reminderMin}
                onChange={(e) => setReminderMin(e.target.value)}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={visibility === "team" ? "default" : "outline"}
              onClick={() => setVisibility("team")}
            >
              Team
            </Button>
            <Button
              type="button"
              size="sm"
              variant={visibility === "personal" ? "default" : "outline"}
              onClick={() => setVisibility("personal")}
            >
              Personal
            </Button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(["none", "daily", "weekdays", "weekly", "monthly", "yearly"] as const).map((r) => (
              <Button
                key={r}
                type="button"
                size="sm"
                variant={recurrence === r ? "default" : "outline"}
                onClick={() => setRecurrence(r)}
              >
                {r}
              </Button>
            ))}
          </div>
        </form>
      </ResponsiveSheet>
    </div>
  );
}
