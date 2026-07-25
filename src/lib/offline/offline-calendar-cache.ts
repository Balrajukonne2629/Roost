/**
 * Local Storage Offline Cache for Calendar Events.
 *
 * Persists calendar events created, updated, or deleted while offline.
 */

import type { CalendarEvent } from "@/lib/calendar";

const CACHE_KEY = "roost_cached_events";

export function getOfflineCalendarEvents(): CalendarEvent[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveOfflineCalendarEvent(event: CalendarEvent): void {
  if (typeof window === "undefined") return;
  try {
    const current = getOfflineCalendarEvents();
    const idx = current.findIndex((e) => e.id === event.id);
    let updated: CalendarEvent[];
    if (idx >= 0) {
      updated = [...current];
      updated[idx] = event;
    } else {
      updated = [event, ...current];
    }
    localStorage.setItem(CACHE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
}

export function removeOfflineCalendarEvent(id: string): void {
  if (typeof window === "undefined") return;
  try {
    const current = getOfflineCalendarEvents();
    const updated = current.filter((e) => e.id !== id);
    localStorage.setItem(CACHE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage errors
  }
}
