/**
 * Local Storage Offline Cache for Study Sessions.
 *
 * Stores study sessions created while offline so they can be retrieved locally
 * before synchronization completes.
 */

import type { StudySessionRow } from "@/lib/repositories/study-sessions.repository";

const CACHE_KEY = "roost_cached_sessions";

export function getOfflineStudySessions(): StudySessionRow[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveOfflineStudySession(session: Record<string, unknown>): void {
  if (typeof window === "undefined") return;
  try {
    const current = getOfflineStudySessions();
    const updated = [session as unknown as StudySessionRow, ...current];
    localStorage.setItem(CACHE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearOfflineStudySession(id: string): void {
  if (typeof window === "undefined") return;
  try {
    const current = getOfflineStudySessions();
    const updated = current.filter((s) => s.id !== id);
    localStorage.setItem(CACHE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage errors
  }
}

export function updateOfflineStudySession(id: string, patch: Record<string, unknown>): void {
  if (typeof window === "undefined") return;
  try {
    const current = getOfflineStudySessions();
    const updated = current.map((s) => (s.id === id ? ({ ...s, ...patch } as StudySessionRow) : s));
    localStorage.setItem(CACHE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage errors
  }
}

