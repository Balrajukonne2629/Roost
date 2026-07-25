# Offline-First Architecture — Roost Academic

This document explains the **Offline-First Subsystem** of Roost Academic, detailing how local storage, queued background sync, conflict resolution, key migration, and diagnostics function together without blocking the user interface.

---

## 1. Subsystem Overview & Sequence Flow

When the browser is offline or connectivity drops, all CRUD operations execute immediately against local `localStorage` caches (`roost_*`) and are queued into `SyncQueueManager`.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant UI as UI Component
    participant Repo as Repository Layer
    participant Cache as LocalStorage Cache (roost_*)
    participant Queue as SyncQueueManager (roost_sync_queue)
    participant Engine as SyncEngine
    participant Cloud as Supabase Postgres

    User->>UI: Create/Edit Task or Event
    UI->>Repo: create(item) / update(id, patch)
    Repo->>Cache: Save item locally
    Repo->>Queue: enqueue(entityType, operation, payload)
    Repo-->>UI: Return optimistic updated item immediately

    note over Engine: Browser regains network connection (networkStatusService)

    Engine->>Queue: getPendingItems()
    loop For Each Queued Item
        Engine->>Cloud: Execute Remote Mutation
        alt Remote Success
            Engine->>Queue: markSynced(item.id)
            Engine->>Cache: Update synced metadata
        else Conflict Detected
            Engine->>Engine: resolveConflict(local, remote)
            Engine->>Cache: Save winning record
            Engine->>Queue: markSynced(item.id)
        end
    end
    Engine->>UI: Emit Reactive Snapshot (useSyncCenter)
```

---

## 2. Key Components

### A. LocalStorage Caches (`roost_*`)
Each domain entity maintains a dedicated local cache module:
- `roost_cached_sessions`: Study timer session records.
- `roost_cached_tasks`: Tasks and Kanban todos.
- `roost_cached_events`: Team calendar events.
- `roost_vault_offline_items`: Explicitly downloaded Vault resources & file content.
- `roost_cached_activities`: Up to 200 activity stream records.
- `roost_team_presence_snapshot`: Member presence state snapshot.
- `roost_cached_notifications`: Up to 300 latest notifications.
- `roost_study_goals`: Local study goals and target focus hours.

---

### B. Sync Queue (`SyncQueueManager`)
- **Storage Key**: `roost_sync_queue`.
- **Item Schema**:
  ```typescript
  interface SyncQueueItem {
    id: string;
    entityType: "study_session" | "task" | "calendar_event" | "vault_resource";
    operation: "create" | "update" | "delete";
    payload: Record<string, unknown>;
    timestamp: string;
    status: "pending" | "syncing" | "failed" | "synced";
    retryCount: number;
    lastError?: string;
  }
  ```
- Operations are executed sequentially (FIFO) to preserve order.

---

### C. Conflict Resolution (`ConflictResolver`)
- **Strategy**: **Last-Modified-Wins (LMW)** based on ISO timestamp comparison (`local.updated_at` vs. `remote.updated_at`).
- **Conflict Log (`roost_conflict_log`)**: Retains up to 50 recent conflict resolution records displaying `entityType`, `entityId`, timestamps, applied resolution, and detection time.

---

### D. Automated Key Migration (`StorageMigration`)
To preserve full backward compatibility when upgrading from previous branding ("Hive") to "Roost", `migrateLocalStorageKeys()` automatically copies legacy keys (`hive_*`) to new keys (`roost_*`) upon application load:

```typescript
const KEY_MAP: Record<string, string> = {
  hive_sync_queue: "roost_sync_queue",
  hive_sync_history: "roost_sync_history",
  hive_conflict_log: "roost_conflict_log",
  hive_cached_notifications: "roost_cached_notifications",
  hive_cached_activities: "roost_cached_activities",
  hive_team_presence_snapshot: "roost_team_presence_snapshot",
  hive_study_goals: "roost_study_goals",
  hive_vault_offline_items: "roost_vault_offline_items",
  hive_offline_study_sessions: "roost_cached_sessions",
  hive_offline_tasks: "roost_cached_tasks",
  hive_offline_calendar_events: "roost_cached_events",
};
```

---

## 3. Diagnostics & Monitoring (`/sync-diagnostics`)
The **Sync Diagnostics** dashboard exposes real-time telemetry:
- **Performance Metrics**: Last sync duration (`ms`), Average sync duration (`ms`), and Total sync operations count.
- **Queue Breakdown**: Grouped count of pending sync items per entity.
- **Conflict History Log**: 50-entry inspection table with resolution timestamps.
- **Sync Event History**: 50-entry log of completed/failed sync runs.
