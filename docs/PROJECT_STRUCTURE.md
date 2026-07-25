# Project Folder Structure — Roost Academic

This document explains the organization of the codebase, detailing every major folder in `src/` and the rationale behind its placement.

---

## 📁 Source Directory Layout (`src/`)

```
src/
├── components/          # Reusable visual components and layouts
│   ├── hive/            # Application-specific layouts, sidebar, topbar, timer, dialogs
│   └── ui/              # Radix UI primitives and low-level design system components
├── integrations/        # External vendor clients and auto-generated types
│   └── supabase/        # Supabase client singleton initialization
├── lib/                 # Core domain logic, repositories, offline engine, and services
│   ├── offline/         # Offline-first storage, sync queue, engine, and caches
│   ├── repositories/    # Decoupled repository layer interfacing UI with storage
│   ├── services/        # Headless application services and React hooks
│   ├── auth.tsx         # Authentication provider and session state
│   ├── calendar.ts      # Calendar data types and helpers
│   ├── chat.ts          # Realtime chat hooks and helper utilities
│   ├── live-sessions.tsx# Live study session store and presence state
│   ├── projects.ts      # Team project store
│   ├── study-analytics.ts# Focus time analytics aggregators
│   ├── todos.ts         # Task domain types
│   ├── utils.ts         # Tailwind Class Name Merger utility (clsx + tailwind-merge)
│   └── vault.ts         # Knowledge Vault item definitions and MIME helpers
├── routes/              # File-based page routes (TanStack Start)
│   ├── __root.tsx       # Root layout shell with HTML document, meta tags & providers
│   ├── index.tsx        # Dashboard page
│   ├── activity.tsx     # Team Activity Feed route (/activity)
│   ├── analytics.tsx    # Study Analytics route (/analytics)
│   ├── announcements.tsx# Workspace Announcements route (/announcements)
│   ├── assistant.tsx    # AI Study Assistant route (/assistant)
│   ├── calendar.tsx     # Team Calendar route (/calendar)
│   ├── chat.tsx         # Team Chat route (/chat)
│   ├── notifications.tsx# Notification Center route (/notifications)
│   ├── offline-downloads.tsx # Offline Downloads route (/offline-downloads)
│   ├── projects.tsx     # Team Projects route (/projects)
│   ├── settings.tsx     # User Settings route (/settings)
│   ├── storage.tsx      # Shared Storage route (/storage)
│   ├── sync-center.tsx  # Sync Center route (/sync-center)
│   ├── sync-diagnostics.tsx # Conflict Logs & Diagnostics route (/sync-diagnostics)
│   ├── tasks.tsx        # Tasks & Kanban route (/tasks)
│   ├── team.tsx         # Team Presence route (/team)
│   ├── timer.tsx        # Study Timer route (/timer)
│   ├── vault.tsx        # Knowledge Vault route (/vault)
│   └── wellbeing.tsx    # Study Wellbeing & Goals route (/wellbeing)
├── styles.css           # Global HSL CSS Design System tokens & Tailwind directives
├── routeTree.gen.ts     # Auto-generated TanStack Router tree definition
├── router.tsx           # Router instance creation and SSR setup
├── ssr.tsx              # Server-Side Rendering entry point
└── start.ts            # TanStack Start framework initialization
```

---

## 🎯 Folder Rationale & Design Goals

### 1. `src/lib/offline/`
- **Why it exists**: Isolates all offline mechanics (Sync Queue, Sync Engine, Conflict Resolver, Key Migration, LocalStorage Adapters). Keeps offline persistence decoupled from UI page logic.

### 2. `src/lib/repositories/`
- **Why it exists**: Provides single-point data access for domain entities (`StudySessions`, `Tasks`, `CalendarEvents`, `VaultResources`, `Presence`, `Activity`, `Notifications`). Guarantees that UI components never directly call `supabase.from()`.

### 3. `src/lib/services/`
- **Why it exists**: Houses headless application services (`NotificationService`, `TeamPresenceService`, `TimerNotificationService`) and abstract providers (`ITimerNotificationProvider`).

### 4. `src/components/hive/`
- **Why it exists**: Contains domain-specific layout components (`AppSidebar`, `TopBar`, `StudyTimer`, `QuickAddDialog`, `AuthScreen`, `ActivityPickerDialog`) distinct from low-level UI primitives.

### 5. `src/components/ui/`
- **Why it exists**: Houses atomic UI primitives (Buttons, Badges, Tabs, Dialogs, Inputs, Tooltips) styled with HSL tokens.

### 6. `src/routes/`
- **Why it exists**: Leverages TanStack Start file-based routing to automatically map routes (`/tasks`, `/calendar`, `/notifications`, `/sync-center`) to URL paths with type-safe parameters.
