# Roost Offline Engine Documentation

## 1. SyncEngine Lifecycle

The `SyncEngine` (`src/lib/offline/sync-engine.ts`) processes pending offline mutations non-blockingly whenever the device is online.

```mermaid
stateDiagram-v2
    [*] --> OfflineState
    OfflineState --> QueueOperation: User Action
    QueueOperation --> SyncQueue: Enqueue Mutation
    OfflineState --> OnlineState: Network Connected / Resume
    OnlineState --> ProcessQueue: SyncEngine.processQueue()
    ProcessQueue --> ExecuteRepo: SyncItem payload
    ExecuteRepo --> MarkSynced: Success (200 OK)
    ExecuteRepo --> IncrementRetry: Error (400/500)
    IncrementRetry --> DeadLetter: Retries >= 3
    MarkSynced --> [*]
    DeadLetter --> [*]
```

---

## 2. Sync Queue & Dead-Letter Isolation

Items in `SyncQueueManager` (`src/lib/offline/sync-queue.model.ts`) maintain status states:
- `pending`: Waiting to be synced.
- `synced`: Successfully committed to Supabase.
- `dead_letter`: Item encountered 3 consecutive un-retryable errors and was quarantined to prevent queue stalling.

---

## 3. Conflict Resolution Engine

`resolveConflict()` in `src/lib/offline/conflict-resolver.ts` uses a **Last Modified Wins (LMW)** algorithm based on ISO 8601 timestamps (`updated_at`). Every detected conflict is stored in local storage (`roost_conflict_log`) for inspection via the Sync Diagnostics page.
