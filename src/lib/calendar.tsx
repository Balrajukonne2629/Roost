import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { calendarEventsRepository } from "@/lib/repositories/calendar-events.repository";
import { networkStatusService } from "@/lib/offline/use-network-status";
import { syncQueueManager } from "@/lib/offline/sync-queue.model";
import { getOfflineCalendarEvents, saveOfflineCalendarEvent, removeOfflineCalendarEvent } from "@/lib/offline/offline-calendar-cache";
import {
  expandRecurringEvents,
  expandSingleEvent,
  formatRecurrenceLabel,
  type RecurrenceFrequency,
  type WeekDay,
  type CalendarEventOccurrence,
  type BaseCalendarEvent,
} from "./calendar/recurrence";
import { deterministicRemindersService } from "@/lib/services/deterministic-reminders.service";

export {
  expandRecurringEvents,
  expandSingleEvent,
  formatRecurrenceLabel,
  type RecurrenceFrequency,
  type WeekDay,
  type CalendarEventOccurrence,
};

export type EventType =
  | "exam" | "assignment" | "study" | "project_deadline"
  | "placement" | "hackathon" | "meeting" | "personal";

export type EventVisibility = "private" | "shared";

export interface EventAttachment { id: string; name: string; url: string }

export interface CalendarEvent extends BaseCalendarEvent {
  id: string;
  creator_id: string;
  title: string;
  description: string | null;
  event_type: EventType;
  subject: string | null;
  starts_at: string;
  ends_at: string | null;
  color: string;
  location: string | null;
  reminder_minutes: number | null;
  visibility: EventVisibility;
  attachments: EventAttachment[];
  recurrence_rule?: RecurrenceFrequency | null;
  recurrence_interval?: number | null;
  recurrence_days?: WeekDay[] | null;
  recurrence_end_date?: string | null;
  recurrence_count?: number | null;
  recurrence_exceptions?: string[] | null;
  created_at: string;
  updated_at: string;
}

export const EVENT_TYPES: { id: EventType; label: string; color: string }[] = [
  { id: "exam",             label: "Exam",             color: "#ef4444" },
  { id: "assignment",       label: "Assignment",       color: "#f59e0b" },
  { id: "study",            label: "Study session",    color: "#22c55e" },
  { id: "project_deadline", label: "Project deadline", color: "#a855f7" },
  { id: "placement",        label: "Placement drive",  color: "#0ea5e9" },
  { id: "hackathon",        label: "Hackathon",        color: "#ec4899" },
  { id: "meeting",          label: "Meeting",          color: "#64748b" },
  { id: "personal",         label: "Personal",         color: "#3b82f6" },
];

export function eventTypeMeta(t: EventType) {
  return EVENT_TYPES.find((x) => x.id === t) ?? EVENT_TYPES[EVENT_TYPES.length - 1];
}

export type NewEvent = Omit<CalendarEvent, "id" | "creator_id" | "created_at" | "updated_at" | "attachments"> & { attachments?: EventAttachment[] };

interface Ctx {
  events: CalendarEvent[];
  ready: boolean;
  create: (e: NewEvent) => Promise<CalendarEvent | null>;
  update: (id: string, patch: Partial<CalendarEvent>) => Promise<void>;
  remove: (id: string) => Promise<void>;
  eventsForDay: (date: Date) => CalendarEventOccurrence[];
  eventsInRange: (from: Date, to: Date) => CalendarEventOccurrence[];
  upcomingExams: CalendarEventOccurrence[];
  todayEvents: CalendarEventOccurrence[];
  tomorrowEvents: CalendarEventOccurrence[];
}

const EvCtx = createContext<Ctx | null>(null);

const startOfDay = (d: Date) => { const x = new Date(d); x.setHours(0,0,0,0); return x; };
const endOfDay = (d: Date) => { const x = new Date(d); x.setHours(23,59,59,999); return x; };

export function CalendarProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!user) { setEvents([]); setReady(false); return; }
    let cancelled = false;

    (async () => {
      try {
        // Fetch via CalendarEventsRepository
        const remoteEvents = await calendarEventsRepository.getAll({ orderBy: { field: "starts_at", ascending: true } });
        const offlineEvents = getOfflineCalendarEvents();

        // Merge remote and offline calendar events (Last Modified Wins / deduplication)
        const eventMap = new Map<string, CalendarEvent>();
        (remoteEvents as unknown as CalendarEvent[]).forEach((e) => eventMap.set(e.id, e));
        offlineEvents.forEach((e) => {
          const existing = eventMap.get(e.id);
          if (!existing || new Date(e.updated_at) > new Date(existing.updated_at)) {
            eventMap.set(e.id, e);
          }
        });

        if (!cancelled) {
          const merged = Array.from(eventMap.values()).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
          setEvents(merged);
          setReady(true);
        }
      } catch (err) {
        console.error("Failed to load calendar events:", err);
        const offline = getOfflineCalendarEvents();
        if (!cancelled) {
          setEvents(offline.sort((a, b) => a.starts_at.localeCompare(b.starts_at)));
          setReady(true);
        }
      }
    })();

    // Realtime channel for remote updates when online
    const ch = supabase
      .channel("calendar-ch")
      .on("postgres_changes", { event: "*", schema: "public", table: "calendar_events" }, (payload) => {
        setEvents((prev) => {
          if (payload.eventType === "DELETE") {
            const old = payload.old as CalendarEvent;
            if (old.visibility === "shared" && old.creator_id !== user.id) toast(`Event removed: ${old.title ?? ""}`);
            return prev.filter((e) => e.id !== old.id);
          }
          const row = payload.new as CalendarEvent;
          const idx = prev.findIndex((e) => e.id === row.id);
          if (idx === -1) {
            if (payload.eventType === "INSERT" && row.visibility === "shared" && row.creator_id !== user.id) {
              toast(`New ${eventTypeMeta(row.event_type).label.toLowerCase()}: ${row.title}`);
            }
            return [...prev, row].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
          }
          if (payload.eventType === "UPDATE" && row.visibility === "shared" && row.creator_id !== user.id) {
            toast(`Event updated: ${row.title}`);
          }
          const next = prev.slice(); next[idx] = row;
          return next.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
        });
      })
      .subscribe();

    return () => { cancelled = true; supabase.removeChannel(ch); };
  }, [user]);

  const create: Ctx["create"] = useCallback(async (e) => {
    if (!user) { toast.error("Sign in required"); return null; }
    const nowIso = new Date().toISOString();

    const payload = {
      creator_id: user.id,
      title: e.title,
      description: e.description ?? null,
      event_type: e.event_type,
      subject: e.subject ?? null,
      starts_at: e.starts_at,
      ends_at: e.ends_at ?? null,
      color: e.color,
      location: e.location ?? null,
      reminder_minutes: e.reminder_minutes ?? null,
      visibility: e.visibility,
      attachments: (e.attachments ?? []) as unknown,
      recurrence_rule: e.recurrence_rule ?? null,
      recurrence_interval: e.recurrence_interval ?? 1,
      recurrence_days: e.recurrence_days ?? [],
      recurrence_end_date: e.recurrence_end_date ?? null,
      recurrence_count: e.recurrence_count ?? null,
      recurrence_exceptions: e.recurrence_exceptions ?? [],
      created_at: nowIso,
      updated_at: nowIso,
    };

    if (networkStatusService.isOnline) {
      try {
        const created = await calendarEventsRepository.create(payload as never);
        const eventObj = created as unknown as CalendarEvent;
        setEvents((prev) => [...prev.filter((x) => x.id !== eventObj.id), eventObj].sort((a, b) => a.starts_at.localeCompare(b.starts_at)));

        if (eventObj.reminder_minutes != null && eventObj.starts_at) {
          deterministicRemindersService.scheduleCalendarReminder({
            id: eventObj.id,
            title: eventObj.title,
            startTime: eventObj.starts_at,
          });
        }

        return eventObj;
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Failed to create event");
        return null;
      }
    } else {
      // Offline mode: save locally & queue create operation
      const localId = `local-event-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
      const localEvent: CalendarEvent = {
        id: localId,
        ...(payload as any),
        attachments: (e.attachments ?? []) as EventAttachment[],
      };

      saveOfflineCalendarEvent(localEvent);
      syncQueueManager.enqueue("calendar_event", "create", payload as Record<string, unknown>);
      setEvents((prev) => [...prev, localEvent].sort((a, b) => a.starts_at.localeCompare(b.starts_at)));
      toast.info("Calendar event saved offline");
      return localEvent;
    }
  }, [user]);

  const update: Ctx["update"] = useCallback(async (id, patch) => {
    const updatedPatch = {
      ...patch,
      updated_at: new Date().toISOString(),
    };

    // Optimistic UI update
    setEvents((prev) =>
      prev
        .map((e) => (e.id === id ? { ...e, ...updatedPatch } : e))
        .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    );

    if (networkStatusService.isOnline) {
      try {
        await calendarEventsRepository.update(id, updatedPatch as never);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Failed to update event");
      }
    } else {
      // Offline mode: update local cache & queue update operation
      const existing = events.find((e) => e.id === id);
      if (existing) {
        const updatedEvent = { ...existing, ...updatedPatch };
        saveOfflineCalendarEvent(updatedEvent);
      }
      syncQueueManager.enqueue("calendar_event", "update", { id, ...updatedPatch } as Record<string, unknown>);
    }
  }, [events]);

  const remove: Ctx["remove"] = useCallback(async (id) => {
    // Optimistic UI update
    setEvents((prev) => prev.filter((e) => e.id !== id));
    removeOfflineCalendarEvent(id);

    if (networkStatusService.isOnline) {
      try {
        await calendarEventsRepository.delete(id);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Failed to delete event");
      }
    } else {
      // Offline mode: queue delete operation
      syncQueueManager.enqueue("calendar_event", "delete", { id });
    }
  }, []);

  const eventsInRange: Ctx["eventsInRange"] = useCallback((from, to) => {
    return expandRecurringEvents(events, from, to);
  }, [events]);

  const eventsForDay: Ctx["eventsForDay"] = useCallback((date) => {
    const from = startOfDay(date);
    const to = endOfDay(date);
    return expandRecurringEvents(events, from, to);
  }, [events]);

  const upcomingExams = useMemo(() => {
    const now = new Date();
    const futureWindow = new Date(now.getTime() + 180 * 24 * 60 * 60 * 1000);
    const examEvents = events.filter((e) => e.event_type === "exam");
    return expandRecurringEvents(examEvents, now, futureWindow).filter(
      (e) => new Date(e.starts_at).getTime() > now.getTime()
    );
  }, [events]);

  const todayEvents = useMemo(() => eventsForDay(new Date()), [eventsForDay]);
  const tomorrowEvents = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return eventsForDay(d);
  }, [eventsForDay]);

  const value: Ctx = { events, ready, create, update, remove, eventsForDay, eventsInRange, upcomingExams, todayEvents, tomorrowEvents };
  return <EvCtx.Provider value={value}>{children}</EvCtx.Provider>;
}

const FALLBACK: Ctx = {
  events: [], ready: false,
  create: async () => null, update: async () => {}, remove: async () => {},
  eventsForDay: () => [], eventsInRange: () => [],
  upcomingExams: [], todayEvents: [], tomorrowEvents: [],
};

export function useCalendar() {
  return useContext(EvCtx) ?? FALLBACK;
}
