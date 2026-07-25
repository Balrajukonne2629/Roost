/**
 * Offline Local Storage Cache for Tasks.
 *
 * Persists tasks created, updated, or deleted while offline.
 */

import type { Todo } from "@/lib/todos";

const CACHE_KEY = "roost_cached_tasks";

export function getOfflineTasks(): Todo[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveOfflineTask(task: Todo): void {
  if (typeof window === "undefined") return;
  try {
    const current = getOfflineTasks();
    const idx = current.findIndex((t) => t.id === task.id);
    let updated: Todo[];
    if (idx >= 0) {
      updated = [...current];
      updated[idx] = task;
    } else {
      updated = [task, ...current];
    }
    localStorage.setItem(CACHE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
}

export function removeOfflineTask(id: string): void {
  if (typeof window === "undefined") return;
  try {
    const current = getOfflineTasks();
    const updated = current.filter((t) => t.id !== id);
    localStorage.setItem(CACHE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage errors
  }
}
