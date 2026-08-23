# Roost Academic · v5.0

A calm, private academic operating system for small student teams (2–5 members) — studying, projects, notes, GATE prep, and deadlines in one offline-first workspace.

---

## 🚀 What's New in v5.0

**Hive Intelligence** — Ask questions about your study data in plain language. 14+ query types (hours, streaks, recaps, goal pacing, recommendations) computed instantly and locally — no AI API, no cost, no hallucination risk.

**Redesigned Dashboard** — Cleaner two-column layout, combined activity/session cards, automatic session summary on completion.

**Android Widgets Rebuilt** — Live updates while studying, proper light/dark theming, working deep links, dynamic subject suggestions.

**Study Wellbeing** — New monthly heatmap view with day drill-down, alongside existing 7-day chart.

**Core fixes** — Long study sessions now save reliably, task completion tracking fixed, correct default screen on launch, and multiple smaller UI/data bugs resolved.

---

## 🛠️ Tech Stack

- **Frontend & Routing**: React 19, TanStack Start, TanStack Router, TanStack Query
- **Styling**: Tailwind CSS v4 with OKLCH academic slate-blue color tokens
- **Backend & Realtime**: Supabase (PostgreSQL, Row-Level Security, Realtime Presence & Broadcast)
- **Mobile Client**: Capacitor 7 (Android) with Jetpack Compose & Glance AppWidgets
- **Desktop Client**: Tauri v2 (Windows NSIS/MSI installers)
- **Architecture**: Repository Pattern, Local Caching, Offline-First Sync Queue Engine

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
│   ├── hive/            # App Shell, Sidebar, Navigation, Timer, Session Summary
│   ├── dashboard/       # Redesigned Dashboard cards & activity blocks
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
│   ├── analytics-engine.ts # Deterministic metrics & recommendations engine
│   └── hive-intent-router.ts # 14+ intent NLP classifier for Hive Intelligence
└── routes/              # TanStack Start Route Definitions
    ├── index.tsx                 # Redesigned Dashboard
    ├── timer.tsx                 # Study Timer
    ├── calendar.tsx              # Team Calendar
    ├── tasks.tsx                 # Tasks & Kanban
    ├── vault.tsx                 # Knowledge Vault
    ├── activity.tsx              # Team Activity Feed
    ├── team.tsx                  # Team Presence
    ├── assistant.tsx             # Hive Intelligence Assistant
    ├── notifications.tsx         # Notification Center
    ├── sync-center.tsx           # Offline Sync Center
    ├── offline-downloads.tsx     # Offline Vault Downloads Manager
    ├── sync-diagnostics.tsx      # Conflict Resolution & Diagnostics
    └── wellbeing.tsx             # Study Wellbeing & Heatmap
```

---

## ⚡ Core Features

### 1. Hive Intelligence (`/assistant`)
- **Deterministic Natural Language Interface**: 14+ distinct intent classifications (activity hours, streaks, focus ratios, pacing, recaps, and multi-entity recommendations).
- **100% Client-Side Computation**: Instant queries directly on synced study sessions, tasks, goals, and calendar events with zero API latency, zero cost, and zero hallucination risk.

### 2. Redesigned Dashboard (`/`)
- **Two-Column Responsive Layout**: Streamlined desktop view preserving clean mobile single-column stacking.
- **Unified Personal Activity & Session Controls**: Live timer controls, subject selection chips, and automatic session completion summary dialog.

### 3. Study Wellbeing & Monthly Heatmap (`/wellbeing`)
- **Interactive Focus Visualizer**: Seamless toggle between 7-Day Bar Chart and Monthly Activity Heatmap.
- **Calendar Day Drill-Down**: Click any tile to inspect exact per-subject study breakdown, session counts, and pacing progress.

### 4. Native Android Widgets (Glance)
- **Interactive Home Screen Controls**: Dedicated Focus Widget with single-action start/pause/stop triggers and dynamic subject chips.
- **Glance Modern Architecture**: Native theme-adaptive styling, deep link navigation, and persistent credential synchronization.

### 5. Offline-First Architecture & Sync Engine
- **Local Persistence**: Operations while offline are stored locally in `roost_*` caches and queued in `SyncQueueManager`.
- **Automatic Background Sync**: Upon reconnection (`networkStatusService`), `SyncEngine` processes pending operations in exact order.
- **Conflict Resolution**: Implements Last-Modified-Wins conflict resolution and maintains a 50-entry persistent log (`/sync-diagnostics`).

### 6. Team Collaboration & Presence
- **Team Activity Feed (`/activity`)**: Realtime chronological activity feed with category filters and search.
- **Team Presence (`/team`)**: Live member presence indicators, current study timers, and active subjects.

---

## 🚀 Setup & Development Instructions

### Prerequisites
- **Node.js**: `v18+` or `v20+`
- **npm** or **pnpm**

### Installation

```bash
# Clone the repository
git clone https://github.com/Balrajukonne2629/Roost.git
cd Roost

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
# Web Dev Server
npm run dev

# Desktop App (Tauri Dev)
npm run dev:desktop
```

### Testing & Building

```bash
# Automated Test Suite (164+ tests)
npm test

# Type Checking
npx tsc --noEmit

# Production Web Build
npm run build

# Android Sync & Build
npm run build:capacitor
npx cap sync android

# Desktop Production Bundle (Windows NSIS / MSI)
npm run build:desktop
```

---

## 🗺️ Future Roadmap

1. **IndexedDB / SQLite Storage Adapter**: Replace LocalStorage for large file attachments in Knowledge Vault.
2. **Desktop System Tray Integration**: Compact floating mini-timer and quick session toggle for Windows/macOS.
3. **Manual Conflict Merge Dialog**: Interactive side-by-side diff resolution for simultaneous multi-field edits.
