# Roost Academic

A calm, private academic operating system for small student teams (2–5 members) — studying, projects, notes, GATE prep, and deadlines in one offline-first workspace.

---

## 🏛️ Architecture Overview

Roost Academic follows a clean, modular **Repository & Offline-First Pattern**. The UI components never communicate directly with Supabase or external APIs; all operations flow through dedicated Repositories and Services.

```
┌─────────────────────────────────────────────────────────┐
│                      UI Components                      │
│     (Dashboard, Timer, Tasks, Calendar, Vault, Team)    │
└────────────────────────────┬────────────────────────────┘
                             │
┌────────────────────────────▼────────────────────────────┐
│                    Service & Hook Layer                 │
│ (NotificationService, TeamPresenceService, SyncCenter) │
└────────────────────────────┬────────────────────────────┘
                             │
┌────────────────────────────▼────────────────────────────┐
│                    Repository Layer                     │
│ (StudySessions, Tasks, Calendar, Vault, Presence, etc.)  │
└──────────────┬───────────────────────────┬──────────────┘
               │                           │
┌──────────────▼──────────────┐ ┌──────────▼──────────────┐
│       Sync Queue Engine     │ │   Offline Caches (Local) │
│ (Background Reconnection)   │ │  (Roost LocalStorage)    │
└──────────────┬──────────────┘ └─────────────────────────┘
               │
┌──────────────▼──────────────┐
│       Supabase Cloud        │
│   (Realtime & Postgres)     │
└─────────────────────────────┘
```

---

## 📂 Folder Structure

```
src/
├── components/          # Reusable UI components & Layouts
│   ├── hive/            # App Shell, Sidebar, Navigation, Timer, Quick-Add
│   └── ui/              # Radix UI Primitives (Button, Dialog, Badge, Tabs, etc.)
├── lib/
│   ├── offline/         # Offline-First Core Architecture
│   │   ├── storage-adapter.interface.ts   # Generic DataAdapter & Repository interfaces
│   │   ├── sync-queue.model.ts          # Sync Queue & Pending Operations Manager
│   │   ├── sync-engine.ts               # Background Sync & Automatic Reconnection
│   │   ├── sync-center.ts               # Reactive Sync Metrics & Snapshot State
│   │   ├── conflict-resolver.ts         # Last-Modified-Wins Conflict Resolver & Log
│   │   ├── storage-migration.ts         # Automatic hive_* -> roost_* Key Migrator
│   │   ├── offline-sessions-cache.ts    # Study Sessions Offline Storage
│   │   ├── offline-tasks-cache.ts       # Tasks Offline Storage
│   │   ├── offline-calendar-cache.ts    # Calendar Events Offline Storage
│   │   ├── offline-resource-manager.ts  # Vault Resource Offline Storage & Downloads
│   │   ├── offline-activity-cache.ts    # Team Activities Offline Storage
│   │   ├── offline-presence-cache.ts    # Team Presence Offline Storage
│   │   └── offline-notification-cache.ts# Notifications Offline Storage
│   ├── repositories/    # Decoupled Repository Layer
│   │   ├── study-sessions.repository.ts
│   │   ├── tasks.repository.ts
│   │   ├── calendar-events.repository.ts
│   │   ├── vault-resources.repository.ts
│   │   ├── activity.repository.ts
│   │   ├── presence.repository.ts
│   │   └── notification.repository.ts
│   └── services/        # Central Services & Hooks
│       ├── team-presence.service.ts
│       ├── notification.service.ts
│       ├── timer-notification-provider.interface.ts
│       ├── web-timer-notification.provider.ts
│       └── timer-notification.service.ts
└── routes/              # TanStack Start Route Definitions
    ├── index.tsx                 # Dashboard
    ├── timer.tsx                 # Study Timer
    ├── calendar.tsx              # Team Calendar
    ├── tasks.tsx                 # Tasks & Kanban
    ├── vault.tsx                 # Knowledge Vault
    ├── activity.tsx              # Team Activity Feed
    ├── team.tsx                  # Team Presence
    ├── notifications.tsx         # Notification Center
    ├── sync-center.tsx           # Offline Sync Center
    ├── offline-downloads.tsx     # Offline Vault Downloads Manager
    ├── sync-diagnostics.tsx      # Conflict Resolution & Diagnostics
    └── wellbeing.tsx             # Study Wellbeing & Goals
```

---

## ⚡ Core Features

### 1. Offline-First Architecture & Sync Engine
- **Local Persistence**: Operations while offline are stored locally in `roost_*` caches and queued in `SyncQueueManager`.
- **Automatic Background Sync**: Upon reconnection (`networkStatusService`), `SyncEngine` processes pending operations in exact order.
- **Conflict Resolution**: Implements Last-Modified-Wins conflict resolution and maintains a 50-entry persistent log (`/sync-diagnostics`).

### 2. Notification Center & Persistent Timer Notifications
- **Notification Inbox (`/notifications`)**: Central inbox for tasks, study goals, team events, and announcements with instant Realtime delivery when online and cached offline fallback.
- **Persistent Study Timer Notifications**: Displays active timer status (`Running`, `Paused`, `On Break`) and elapsed time via Web Notifications API / ServiceWorker with native Mobile Provider compatibility (`ITimerNotificationProvider`).

### 3. Team Collaboration & Presence
- **Team Activity Feed (`/activity`)**: Realtime chronological activity feed with category filters (`All`, `Study`, `Tasks`, `Calendar`, `Resources`, `Team`, `System`) and search.
- **Team Presence (`/team`)**: Live member presence indicator dots (Online in emerald, Studying in blue pulse, Offline in muted slate), current study timers, and focus subjects.

---

## 🚀 Setup & Development Instructions

### Prerequisites
- **Node.js**: `v18+` or `v20+`
- **npm** or **pnpm**

### Installation

```bash
# Clone the repository
git clone https://github.com/Balrajukonne2629/konne-balraju.git
cd "Hive Academic"

# Install dependencies
npm install
```

### Environment Variables

Create a `.env` file in the root directory:

```env
VITE_SUPABASE_URL=https://your-supabase-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

### Running Locally

```bash
npm run dev
```

### Type Checking & Production Build

```bash
# Typecheck
npx tsc --noEmit

# Production Build
npm run build
```

---

## 🗺️ Future Roadmap

1. **IndexedDB / SQLite Storage Adapter**: Replace LocalStorage for large file attachments in Vault Downloads.
2. **Native Mobile Notifications**: Implement Capacitor / React Native `ITimerNotificationProvider` for iOS and Android lock-screen controls.
3. **Manual Conflict Merge Dialog**: Provide interactive side-by-side diff resolution for simultaneous multi-field edits.
