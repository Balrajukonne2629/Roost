# Developer & Contributing Guide — Roost Academic

Welcome to the **Roost Academic** codebase! This guide outlines our architectural standards, design principles, naming conventions, and contribution workflows.

---

## 📜 Core Architectural Principles

### 1. The Offline-First Principle
- Every feature MUST work seamlessly when disconnected from the internet.
- All write operations MUST update local storage caches (`roost_*`) first and enqueue a sync item into `SyncQueueManager`.
- The UI MUST never block waiting for network HTTP responses. Optimistic state updates must be rendered instantly.

### 2. The Repository Boundary Rule
- UI pages and components MUST NEVER invoke `supabase.from()` directly.
- All data access MUST pass through the designated Repository in `src/lib/repositories/` (e.g., `TaskRepository`, `NotificationRepository`).
- Repositories encapsulate network status checks, local cache updates, queueing, and fallback logic.

### 3. Decoupled Service Pattern
- Business logic and background processes MUST reside in headless Services under `src/lib/services/` (e.g., `NotificationService`, `TimerNotificationService`).
- UI components consume services via custom React hooks (`useNotifications()`, `useTeamPresence()`, `useSyncCenter()`).

---

## 🎨 Coding & Naming Conventions

### File & Folder Naming
- **Repositories**: `[entity].repository.ts` (e.g., `notification.repository.ts`, `tasks.repository.ts`)
- **Services**: `[feature].service.ts` (e.g., `team-presence.service.ts`, `timer-notification.service.ts`)
- **Offline Caches**: `offline-[entity]-cache.ts` (e.g., `offline-notification-cache.ts`)
- **React Components**: `kebab-case.tsx` (e.g., `app-sidebar.tsx`, `quick-add-dialog.tsx`)
- **Route Definitions**: `src/routes/[route-name].tsx`

### TypeScript Guidelines
- Enable strict mode compliance (`npx tsc --noEmit`).
- Explicitly type function signatures, API parameters, and interface props.
- Avoid using `any` unless working with custom untyped Supabase tables (use `(supabase.from as any)("custom_table")` with explicit casting).

### Styling & UI Conventions
- Use existing Tailwind HSL design tokens (`bg-background`, `bg-muted`, `text-foreground`, `border-border`).
- Reuse existing visual surfaces (`hive-card`) for layout containers.
- Include `focus-visible:ring-2 focus-visible:ring-ring` on interactive controls for accessibility compliance.

---

## 🔄 Step-by-Step Contribution Workflow

1. **Pull Latest Changes**: Ensure your workspace branch is clean and up to date.
2. **Implement Changes**: Follow the Repository & Service pattern for any new features.
3. **Verify Type Safety**: Run `npx tsc --noEmit` to ensure zero compilation errors are introduced.
4. **Validate Production Build**: Run `npm run build` if route structures, metadata, or assets were added.
5. **Update Documentation**: Maintain doc integrity by logging changes in `README.md` and `docs/PRODUCTION_READINESS_REPORT.md`.
