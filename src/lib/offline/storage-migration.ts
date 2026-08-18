/**
 * Offline Storage Key Migration.
 *
 * Automatically migrates existing 'hive_*' storage keys to 'roost_*'
 * on application load for full backward compatibility without data loss.
 * Uses getStorageAdapter() to ensure platform independence for mobile apps.
 */

import { getStorageAdapter } from "./platform-storage.adapter";

const KEY_MAP: Record<string, string> = {
  hive_sync_history: "roost_sync_history",
  hive_cached_notifications: "roost_cached_notifications",
  hive_conflict_log: "roost_conflict_log",
  hive_cached_activities: "roost_cached_activities",
  hive_team_presence_snapshot: "roost_team_presence_snapshot",
  hive_sync_queue: "roost_sync_queue",
  hive_study_goals: "roost_study_goals",
  hive_offline_vault_resources: "roost_vault_offline_items",
  hive_vault_offline_items: "roost_vault_offline_items",
  hive_offline_study_sessions: "roost_cached_sessions",
  hive_cached_sessions: "roost_cached_sessions",
  hive_offline_tasks: "roost_cached_tasks",
  hive_cached_tasks: "roost_cached_tasks",
  hive_offline_calendar_events: "roost_cached_events",
  hive_cached_events: "roost_cached_events",
};

export function migrateLocalStorageKeys(): void {
  const storage = getStorageAdapter();

  try {
    Object.entries(KEY_MAP).forEach(([oldKey, newKey]) => {
      const existingOld = storage.getItem(oldKey);
      if (existingOld && !storage.getItem(newKey)) {
        storage.setItem(newKey, existingOld);
      }
    });
  } catch {
    // Ignore storage errors
  }
}

// Auto-run key mapping migration on load
migrateLocalStorageKeys();

export * from "./data-migration.service";

