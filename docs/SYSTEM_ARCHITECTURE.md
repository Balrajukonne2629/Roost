# System Architecture — Roost Academic

This document provides a comprehensive overview of the technical architecture of **Roost Academic**, a calm, private academic operating system designed for student teams (2–5 members).

---

## 1. High-Level Architecture Diagram

```mermaid
graph TD
    subgraph UI Layer
        UI_Dash[Dashboard / Index]
        UI_Timer[Study Timer]
        UI_Tasks[Tasks & Kanban]
        UI_Cal[Calendar]
        UI_Vault[Knowledge Vault]
        UI_Notif[Notification Center]
        UI_Sync[Sync Center & Diagnostics]
    end

    subgraph Service & Hook Layer
        Svc_Notif[NotificationService]
        Svc_TimerNotif[TimerNotificationService]
        Svc_Presence[TeamPresenceService]
        Svc_Sync[SyncCenterService / useSyncCenter]
    end

    subgraph Repository Layer
        Repo_Sessions[StudySessionsRepository]
        Repo_Tasks[TaskRepository]
        Repo_Events[CalendarEventsRepository]
        Repo_Vault[VaultResourcesRepository]
        Repo_Presence[PresenceRepository]
        Repo_Activity[ActivityRepository]
        Repo_Notif[NotificationRepository]
    end

    subgraph Offline & Sync Engine Layer
        Queue[SyncQueueManager]
        Engine[SyncEngine]
        Resolver[ConflictResolver - Last Modified Wins]
        Migrator[StorageMigration]
        Caches[Roost LocalStorage Caches]
    end

    subgraph Supabase Cloud
        Supa_DB[(Postgres Database)]
        Supa_Realtime[Supabase Realtime Channel & Presence]
    end

    UI_Dash --> Svc_Presence
    UI_Dash --> Svc_Notif
    UI_Timer --> Svc_TimerNotif
    UI_Notif --> Svc_Notif
    UI_Sync --> Svc_Sync

    Svc_Notif --> Repo_Notif
    Svc_Presence --> Repo_Presence
    Svc_Sync --> Engine

    UI_Tasks --> Repo_Tasks
    UI_Cal --> Repo_Events
    UI_Vault --> Repo_Vault

    Repo_Sessions --> Queue
    Repo_Tasks --> Queue
    Repo_Events --> Queue
    Repo_Vault --> Queue

    Repo_Sessions --> Caches
    Repo_Tasks --> Caches
    Repo_Events --> Caches
    Repo_Vault --> Caches
    Repo_Notif --> Caches

    Queue --> Engine
    Engine --> Resolver
    Engine --> Supa_DB

    Repo_Presence --> Supa_Realtime
    Repo_Activity --> Supa_Realtime
    Repo_Notif --> Supa_Realtime
```

---

## 2. Layer Definitions & Component Breakdown

### A. UI Layer
- **Framework**: Built on React 18 and TanStack Start / TanStack Router.
- **Styling**: Tailwind CSS with custom HSL tokens, glassmorphism card surfaces (`hive-card`), and Lucide React icons.
- **Boundary Rule**: Components consume state purely through custom hooks and services. Direct Supabase client imports inside UI pages are strictly prohibited.

### B. Service & Hook Layer
- **NotificationService**: Reactive store managing unread badge counts, notification filtering, and real-time prepending.
- **TimerNotificationService**: Provider wrapper for persistent lock-screen/browser notifications (`ITimerNotificationProvider`).
- **TeamPresenceService**: Manages member presence indicators (`online`, `studying`, `break`, `offline`).
- **SyncCenterService**: Exposes reactive snapshots of network state, pending sync queues, and diagnostic metrics.

### C. Repository Layer
- Implements `IBaseRepository<T>` and `IDataAdapter<T>`.
- Wraps all CRUD operations with fallback logic: when online, calls Supabase Postgres; when offline, reads/writes to local caches and enqueues operations into the `SyncQueueManager`.

### D. Offline Layer
- **SyncQueueManager**: Persistent FIFO queue (`roost_sync_queue`) storing pending create, update, and delete payloads.
- **SyncEngine**: Background process that monitors connectivity (`networkStatusService`) and automatically flushes queued items to Supabase.
- **ConflictResolver**: Enforces a Last-Modified-Wins strategy comparing local `updated_at` against remote timestamps and logs resolutions into `roost_conflict_log`.

### E. Realtime & Notification Flow
- **Presence Channel**: Uses Supabase Realtime Presence (`room:team_presence`) for sub-second status broadcasts.
- **Activity & Notification Stream**: Listens to Postgres changes on `team_activities` and `notifications` tables.
