# Roost Architecture Documentation

## Overview
Roost is a production-grade, offline-first academic operating system built with a **Dual-Target Build Architecture** using React 19, TypeScript, TanStack Router, TanStack Start (Web SSR), and Capacitor (Android SPA).

---

## 1. High-Level Architecture Diagram

```mermaid
graph TD
    subgraph Client Environments
        WebClient["Web Browser (Nitro SSR + Hydrate)"]
        AndroidClient["Android App (Capacitor SPA + Static root)"]
    end

    subgraph Core Shared Application Layer
        Router["TanStack Router (Single Route Tree)"]
        UI["Shared UI Components (Tailwind v4 + Shadcn)"]
        Repo["Repository Layer (Tasks, Calendar, Presence, Activity)"]
        Offline["Offline Engine (SyncQueue, StorageAdapters, ConflictResolver)"]
    end

    subgraph External Backend
        Supabase["Supabase Cloud (PostgreSQL, Auth, Broadcast Channels)"]
    end

    WebClient --> Router
    AndroidClient --> Router
    Router --> UI
    UI --> Repo
    Repo --> Offline
    Offline --> Supabase
```

---

## 2. Layer Definitions

### A. Route & UI Layer (`src/routes/` & `src/components/`)
* **Routing**: Single route tree defined via `@tanstack/react-router`.
* **Design System**: Built with Tailwind CSS v4 and Radix UI primitives.
* **Safe-Area Utilities**: Edge-to-edge support with `pt-safe`, `pb-safe`, `pl-safe`, `pr-safe` (`env(safe-area-inset-*)`).

### B. Repository Layer (`src/lib/repositories/`)
* Isolates direct database calls. Repositories handle query execution, error handling, and offline fallback queueing.
* Key Repositories:
  - `tasksRepository`: Personal and group task CRUD operations.
  - `calendarEventsRepository`: Academic exams, assignments, study sessions.
  - `presenceRepository`: Live team member status updates.
  - `vaultResourcesRepository`: Knowledge vault resources and files.

### C. Offline Engine Layer (`src/lib/offline/`)
* **SyncEngine**: Non-blocking background sync loop listening for network status changes.
* **SyncQueueManager**: Local-storage backed queue manager handling retry logic (`incrementRetry`) and dead-letter queue isolation for corrupted payloads.
* **ConflictResolver**: Last Modified Wins (LMW) timestamp evaluation with a 50-entry diagnostic audit log.

---

## 3. Dual-Target Build System

| Build Target | Command | Vite Plugin Setup | Output |
| :--- | :--- | :--- | :--- |
| **Web SSR** | `npm run build` | `@lovable.dev/vite-tanstack-config` + Nitro Server | `.output/server` + `.output/public` |
| **Android SPA** | `npm run build:capacitor` | `@vitejs/plugin-react` + `@tanstack/router-plugin` | `.output/public` (0 SSR code) |
