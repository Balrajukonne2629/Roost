/**
 * Universal Search Service.
 *
 * Orchestrates cross-entity searching across Repositories and local offline caches.
 * Ranks results by match quality, recency, and alphabetical ordering.
 */

import { useState, useEffect, useCallback } from "react";
import { getStorageAdapter } from "@/lib/offline/platform-storage.adapter";
import { tasksRepository, type TaskRow } from "@/lib/repositories/tasks.repository";
import { calendarEventsRepository, type CalendarEventRow } from "@/lib/repositories/calendar-events.repository";
import { vaultResourcesRepository } from "@/lib/repositories/vault-resources.repository";
import { notificationRepository, type NotificationItem } from "@/lib/repositories/notification.repository";
import { activityRepository, type ActivityItem } from "@/lib/repositories/activity.repository";
import { studySessionsRepository, type StudySessionRow } from "@/lib/repositories/study-sessions.repository";
import { networkStatusService } from "@/lib/offline/use-network-status";
import { supabase } from "@/integrations/supabase/client";
import type { VaultItem } from "@/lib/vault";

export type SearchEntityType =
  | "task"
  | "calendar_event"
  | "study_session"
  | "vault_resource"
  | "notification"
  | "member"
  | "activity"
  | "announcement"
  | "project";

export interface SearchResultItem {
  id: string;
  entityType: SearchEntityType;
  title: string;
  subtitle: string;
  url: string;
  updatedAt?: string;
  badgeLabel: string;
  badgeClass?: string;
}

const RECENT_SEARCHES_KEY = "roost_recent_searches";
const MAX_RECENT_SEARCHES = 20;

export function getRecentSearches(): string[] {
  try {
    const raw = getStorageAdapter().getItem(RECENT_SEARCHES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveRecentSearch(query: string): void {
  const q = query.trim();
  if (!q) return;

  try {
    const current = getRecentSearches();
    const filtered = current.filter((item) => item.toLowerCase() !== q.toLowerCase());
    const updated = [q, ...filtered].slice(0, MAX_RECENT_SEARCHES);
    getStorageAdapter().setItem(RECENT_SEARCHES_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage errors
  }
}

export function clearRecentSearches(): void {
  try {
    getStorageAdapter().removeItem(RECENT_SEARCHES_KEY);
  } catch {
    // Ignore storage errors
  }
}

function calculateScore(query: string, title: string, subtitle: string): number {
  const q = query.toLowerCase();
  const t = title.toLowerCase();
  const s = subtitle.toLowerCase();

  if (t === q) return 100;
  if (t.startsWith(q)) return 80;
  if (s.startsWith(q)) return 60;
  if (t.includes(q)) return 40;
  if (s.includes(q)) return 20;

  return 0;
}

export class UniversalSearchService {
  public async search(query: string, limit = 20): Promise<SearchResultItem[]> {
    const q = query.trim().toLowerCase();
    if (!q) return [];

    const results: SearchResultItem[] = [];

    // Parallel retrieval from repositories and authoritative tables
    const [tasks, events, sessions, vaultItems, notifs, activities, profilesResult] = await Promise.all([
      tasksRepository.getAll().catch(() => []),
      calendarEventsRepository.getAll().catch(() => []),
      studySessionsRepository.getAll().catch(() => []),
      vaultResourcesRepository.getAll().catch(() => []),
      notificationRepository.getAll().catch(() => []),
      activityRepository.getAll().catch(() => []),
      supabase.from("profiles").select("id, full_name, department").then((res) => res, () => ({ data: [] })),
    ]);

    const profiles = (profilesResult as any)?.data || [];

    // 1. Tasks
    (tasks as TaskRow[]).forEach((t) => {
      const score = calculateScore(q, t.title, t.priority || "");
      if (score > 0) {
        results.push({
          id: `task-${t.id}`,
          entityType: "task",
          title: t.title,
          subtitle: `Priority: ${t.priority} · Status: ${t.status}`,
          url: "/tasks",
          updatedAt: t.updated_at || undefined,
          badgeLabel: "Task",
          badgeClass: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
        });
      }
    });

    // 2. Calendar Events
    (events as CalendarEventRow[]).forEach((e) => {
      const score = calculateScore(q, e.title, e.description || "");
      if (score > 0) {
        results.push({
          id: `event-${e.id}`,
          entityType: "calendar_event",
          title: e.title,
          subtitle: `Type: ${e.event_type} · ${new Date(e.starts_at).toLocaleDateString()}`,
          url: "/calendar",
          updatedAt: e.updated_at || undefined,
          badgeLabel: "Calendar",
          badgeClass: "bg-purple-500/10 text-purple-600 border-purple-500/20",
        });
      }
    });

    // 3. Study Sessions
    (sessions as StudySessionRow[]).forEach((s) => {
      const score = calculateScore(q, s.subject, s.notes || "");
      if (score > 0) {
        results.push({
          id: `session-${s.id}`,
          entityType: "study_session",
          title: s.subject,
          subtitle: `Focus: ${Math.round(s.focus_seconds / 60)}m · Notes: ${s.notes || "None"}`,
          url: "/timer",
          updatedAt: s.ended_at || s.started_at,
          badgeLabel: "Study",
          badgeClass: "bg-blue-500/10 text-blue-600 border-blue-500/20",
        });
      }
    });

    // 4. Knowledge Vault Items
    (vaultItems as VaultItem[]).forEach((v) => {
      const score = calculateScore(q, v.title, `${v.folder} · ${v.kind}`);
      if (score > 0) {
        results.push({
          id: `vault-${v.id}`,
          entityType: "vault_resource",
          title: v.title,
          subtitle: `Folder: ${v.folder} · Kind: ${v.kind}`,
          url: "/vault",
          updatedAt: v.updated_at,
          badgeLabel: "Vault",
          badgeClass: "bg-amber-500/10 text-amber-600 border-amber-500/20",
        });
      }
    });

    // 5. Notifications
    (notifs as NotificationItem[]).forEach((n) => {
      const score = calculateScore(q, n.title, n.description);
      if (score > 0) {
        results.push({
          id: `notif-${n.id}`,
          entityType: "notification",
          title: n.title,
          subtitle: n.description,
          url: "/notifications",
          updatedAt: n.created_at,
          badgeLabel: "Notification",
          badgeClass: "bg-rose-500/10 text-rose-600 border-rose-500/20",
        });
      }
    });

    // 6. Team Members (from authoritative profiles)
    profiles.forEach((p: any) => {
      const name = p.full_name || "Workspace Member";
      const dept = p.department || "Academic Member";
      const score = calculateScore(q, name, dept);
      if (score > 0) {
        results.push({
          id: `member-${p.id}`,
          entityType: "member",
          title: name,
          subtitle: dept,
          url: "/team",
          badgeLabel: "Member",
          badgeClass: "bg-indigo-500/10 text-indigo-600 border-indigo-500/20",
        });
      }
    });

    // 7. Team Activity
    (activities as ActivityItem[]).forEach((a) => {
      const score = calculateScore(q, a.description, a.user_name);
      if (score > 0) {
        results.push({
          id: `act-${a.id}`,
          entityType: "activity",
          title: a.description,
          subtitle: `By ${a.user_name}`,
          url: "/activity",
          updatedAt: a.created_at,
          badgeLabel: "Activity",
          badgeClass: "bg-teal-500/10 text-teal-600 border-teal-500/20",
        });
      }
    });

    // Rank results
    results.sort((a, b) => {
      const scoreA = calculateScore(q, a.title, a.subtitle);
      const scoreB = calculateScore(q, b.title, b.subtitle);

      if (scoreA !== scoreB) return scoreB - scoreA;

      const dateA = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
      const dateB = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
      if (dateA !== dateB) return dateB - dateA;

      return a.title.localeCompare(b.title);
    });

    return results.slice(0, limit);
  }
}

export const universalSearchService = new UniversalSearchService();

/**
 * Custom React Hook for Universal Search with Debouncing.
 */
export function useUniversalSearch() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [isOnline, setIsOnline] = useState(() => networkStatusService.isOnline);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => getRecentSearches());

  useEffect(() => {
    const unsub = networkStatusService.subscribe(() => {
      setIsOnline(networkStatusService.isOnline);
    });
    return () => unsub();
  }, []);

  const executeSearch = useCallback(async (q: string) => {
    if (!q.trim()) {
      setResults([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const items = await universalSearchService.search(q);
      setResults(items);
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      executeSearch(query);
    }, 200);

    return () => clearTimeout(timer);
  }, [query, executeSearch]);

  const commitSearch = (q: string) => {
    saveRecentSearch(q);
    setRecentSearches(getRecentSearches());
  };

  const clearHistory = () => {
    clearRecentSearches();
    setRecentSearches([]);
  };

  return {
    query,
    setQuery,
    results,
    loading,
    isOnline,
    recentSearches,
    commitSearch,
    clearHistory,
  };
}
