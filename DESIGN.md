# Roost Design System Specification (Stitch-Ready)

> **Version**: 4.0.0 (Tailwind v4 Native / OKLCH)  
> **Target Platforms**: Desktop (Tauri / Web) & Mobile (Android Capacitor)  
> **Source CSS**: `src/styles.css`  
> **Design Theme**: Clean, calm, high-density academic operating system

---

## 1. Color Palette (OKLCH Color Space)

Roost uses high-fidelity OKLCH color primitives for perceptual uniformity across display densities and light/dark modes.

### 1.1 Core Tokens

| Token | CSS Variable | Light Mode OKLCH | Dark Mode OKLCH | Usage |
|---|---|---|---|---|
| **Background** | `--background` | `oklch(0.985 0.002 100)` | `oklch(0.19 0.005 260)` | Main canvas & window background |
| **Foreground** | `--foreground` | `oklch(0.22 0.01 250)` | `oklch(0.92 0.005 250)` | Primary body typography & dark icons |
| **Card** | `--card` | `oklch(1 0 0)` | `oklch(0.235 0.006 260)` | Elevated surfaces, panels, cards |
| **Card Foreground** | `--card-foreground` | `oklch(0.22 0.01 250)` | `oklch(0.92 0.005 250)` | Content text within cards |
| **Popover** | `--popover` | `oklch(1 0 0)` | `oklch(0.235 0.006 260)` | Menus, dropdowns, floating modals |
| **Popover Foreground** | `--popover-foreground`| `oklch(0.22 0.01 250)` | `oklch(0.92 0.005 250)` | Text within floating menus |
| **Primary** | `--primary` | `oklch(0.62 0.14 250)` | `oklch(0.68 0.13 245)` | Brand blue, primary buttons, active tabs |
| **Primary Foreground** | `--primary-foreground`| `oklch(0.99 0 0)` | `oklch(0.15 0.01 260)` | Text/icons on primary button surfaces |
| **Secondary** | `--secondary` | `oklch(0.96 0.005 250)` | `oklch(0.27 0.007 260)` | Secondary pill buttons, badge backgrounds |
| **Secondary Foreground** | `--secondary-foreground` | `oklch(0.3 0.02 250)` | `oklch(0.92 0.005 250)` | Text inside secondary elements |
| **Muted** | `--muted` | `oklch(0.96 0.005 250)` | `oklch(0.26 0.006 260)` | Subtle backdrops, table headers |
| **Muted Foreground** | `--muted-foreground` | `oklch(0.52 0.02 250)` | `oklch(0.65 0.01 250)` | Subtitles, helper text, timestamps |
| **Accent** | `--accent` | `oklch(0.95 0.01 250)` | `oklch(0.3 0.008 260)` | Hover item highlights, selection state |
| **Accent Foreground** | `--accent-foreground` | `oklch(0.3 0.02 250)` | `oklch(0.95 0.005 250)` | Text on hovered/selected items |
| **Destructive** | `--destructive` | `oklch(0.6 0.2 25)` | `oklch(0.65 0.19 25)` | Error states, delete actions, unread badges |
| **Destructive Foreground** | `--destructive-foreground` | `oklch(0.99 0 0)` | `oklch(0.98 0 0)` | Text on error badges |
| **Border** | `--border` | `oklch(0.92 0.005 250)` | `oklch(0.3 0.006 260)` | Hairlines, card dividers, table borders |
| **Input** | `--input` | `oklch(0.94 0.005 250)` | `oklch(0.28 0.006 260)` | Input field boundaries |
| **Ring** | `--ring` | `oklch(0.62 0.14 250)` | `oklch(0.68 0.13 245)` | Focus rings and accessibility halos |

---

### 1.2 Sidebar Tokens

| Token | CSS Variable | Light Mode OKLCH | Dark Mode OKLCH |
|---|---|---|---|
| **Sidebar BG** | `--sidebar` | `oklch(0.965 0.003 250)` | `oklch(0.215 0.005 260)` |
| **Sidebar FG** | `--sidebar-foreground` | `oklch(0.3 0.02 250)` | `oklch(0.82 0.005 250)` |
| **Sidebar Primary** | `--sidebar-primary` | `oklch(0.62 0.14 250)` | `oklch(0.68 0.13 245)` |
| **Sidebar Accent** | `--sidebar-accent` | `oklch(0.93 0.006 250)` | `oklch(0.28 0.007 260)` |
| **Sidebar Accent FG** | `--sidebar-accent-foreground` | `oklch(0.22 0.01 250)` | `oklch(0.95 0.005 250)` |
| **Sidebar Border** | `--sidebar-border` | `oklch(0.9 0.005 250)` | `oklch(0.28 0.006 260)` |

---

### 1.3 Academic Live Status Tokens

| Status Type | CSS Variable | Light Mode OKLCH | Dark Mode OKLCH | Dot / Indicator |
|---|---|---|---|---|
| **Studying** | `--status-studying` | `oklch(0.72 0.16 145)` | `oklch(0.75 0.16 145)` | Emerald Green 🟢 |
| **Break / Paused** | `--status-break` | `oklch(0.78 0.14 75)` | `oklch(0.8 0.14 75)` | Warm Amber ☕ |
| **Coding** | `--status-coding` | `oklch(0.65 0.16 265)` | `oklch(0.72 0.15 265)` | Indigo / Blue 💻 |
| **Reading** | `--status-reading` | `oklch(0.7 0.13 200)` | `oklch(0.75 0.13 200)` | Cyan / Teal 📖 |
| **Offline** | `--status-offline` | `oklch(0.6 0.01 250)` | `oklch(0.55 0.01 250)` | Neutral Gray ⚫ |

---

## 2. Typography Hierarchy

### 2.1 Font Stack
```css
font-family: var(--font-sans);
/* "Inter", "Geist", "SF Pro Display", ui-sans-serif, system-ui, sans-serif */
font-feature-settings: "cv02", "cv03", "cv04", "cv11";
-webkit-font-smoothing: antialiased;
```

### 2.2 Scale & Weight Guide

| Class | Font Size | Line Height | Tracking | Weight | Semantic Role |
|---|---|---|---|---|---|
| `text-[9px]` | 9px | 12px | Normal | 600 | Compact collapsed badge counter |
| `text-[10px]` | 10px | 14px | `tracking-wider` | 700 / Bold | Sidebar section labels (UPPERCASE) |
| `text-[11px]` | 11px | 14px | Normal | 600 / Mono | Monospace session timers, pill badges |
| `text-xs` (`12px`) | 12px | 16px | Normal | 400 / 500 | Metadata, helper descriptions, timestamps |
| `text-[13px]` | 13px | 18px | Normal | 500 / 600 | Navigation links, table cells, form items |
| `text-sm` (`14px`) | 14px | 20px | `-0.01em` | 500 / 600 | Body copy, cards headers, buttons, inputs |
| `text-base` (`16px`) | 16px | 24px | `-0.015em` | 600 | Mobile header titles, dialog titles |
| `text-xl` (`20px`) | 20px | 28px | `-0.02em` | 600 / 700 | Section titles, dashboard hero headers |
| `text-7xl` (`72px`) | 72px | 1 | `-0.04em` | 700 / 800 | Big 404 / large timer counter displays |

---

### 2.3 Three-Tier Text Contrast Hierarchy

To ensure instant glanceability and eliminate visual squinting across high-density dashboard views:

1. **Tier 1: Primary (`text-foreground`)**
   - **Role**: Headline data, large values, primary subject titles, active numeric metrics.
   - **Token**: `text-foreground` (100% luminance contrast).

2. **Tier 2: Secondary (`text-foreground/75` or high-contrast `--muted-foreground`)**
   - **Role**: Glanceable labels (`FOCUS`, `STREAK`, `SESSIONS`, `TEAM`), secondary metric values (`TODAY 0m 0%`), active session descriptions, teammate sub-status labels, weekly progress pacing copy.
   - **Token**: `text-foreground/75` / `text-foreground/80` (clearly readable at a glance, never styled as faint background chrome).

3. **Tier 3: Tertiary (`text-muted-foreground/60`, `border-border/50`)**
   - **Role**: Pure structural chrome, subtle container dividers, empty gauge track rings, ambient card backdrops.
   - **Token**: `text-muted-foreground/60` (faint, strictly non-essential content).

## 3. Border Radii & Elevation

### 3.1 Border Radius Tokens
- **Base Radius (`--radius`)**: `0.625rem` (10px)
- **`--radius-sm`**: `calc(var(--radius) - 4px)` = `6px` (badges, micro tags)
- **`--radius-md`**: `calc(var(--radius) - 2px)` = `8px` (inputs, buttons, list items)
- **`--radius-lg`**: `var(--radius)` = `10px` (cards, containers, dialogs)
- **`--radius-xl`**: `calc(var(--radius) + 4px)` = `14px` (floating control decks)
- **`--radius-2xl`**: `calc(var(--radius) + 8px)` = `18px` (modal panels, hero containers)

### 3.2 Elevation & Hairlines
```css
/* Card Container */
@utility hive-card {
  background-color: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  box-shadow: 0 1px 2px 0 oklch(0 0 0 / 0.04);
}

/* Hairline Separators */
@utility hive-hairline {
  border-color: var(--color-border);
}
```

---

## 4. Spacing & Mobile Touch Metrics

| Utility / Pattern | Definition | Context |
|---|---|---|
| `pt-safe` / `pb-safe` | `padding: env(safe-area-inset-*)` | Android notch / navigation bar insets |
| `touch-target` | `min-height: 44px; min-width: 44px;` | Minimum touch size for mobile buttons & links |
| `touch-target-lg` | `min-height: 48px; min-width: 48px;` | Primary actions & bottom FAB triggers |
| `touch-scrolling` | `-webkit-overflow-scrolling: touch; overscroll-behavior-y: contain;` | Momentum scroll inside mobile viewport |
| **Desktop Header** | `height: 52px` (`h-13`), `px-5` | Sticky top app bar with live status pill |
| **Desktop Sidebar** | Expanded: `232px`, Collapsed: `60px` | Sticky left navigation panel |
| **Mobile Drawer** | `w-72 max-w-[80vw]` | Slide-out overlay drawer |

---

## 5. Component Layout Contracts

### 5.1 Desktop vs Mobile Shell Partitioning

```
Desktop Architecture (>= 768px):
+-----------------------------------------------------------------------------------+
|  [Sidebar: 232px / 60px]  |  [Desktop Header: TopBar h-13]                       |
|  - Logo & Brand           |  - Cmd+K Search trigger                              |
|  - Grouped Nav Items      |  - Active Study Session Live Pill                    |
|  - Unread Badges          |  - Notifications & Theme Toggle & Profile Dropdown   |
|  - Pinned Settings        +------------------------------------------------------+
|  - Collapse Toggle Button |  [Main Content View: <Outlet />]                     |
|                           |  - Dashboard / Analytics / Vault / Chat Grid Layout  |
+-----------------------------------------------------------------------------------+

Mobile Architecture (< 768px):
+-----------------------------------------------------------------------------------+
|  [Mobile Header: TopBar h-12]                                                     |
|  - Hamburger Trigger | Roost Logo | Live Pill | Search | Profile Avatar         |
+-----------------------------------------------------------------------------------+
|  [Main Content View: <Outlet />] (touch-scrolling, pb-safe)                       |
+-----------------------------------------------------------------------------------+
|  [Slide-out Drawer: MobileNav] (when open: max-w-[80vw], 44px touch targets)     |
|  [Floating Action Button: DashboardFab] (Quick Add modal trigger)                 |
+-----------------------------------------------------------------------------------+
```

### 5.2 Navigation Taxonomy
- **Focus**: `Dashboard` (`/`), `Study Timer` (`/timer`)
- **Organize**: `Calendar` (`/calendar`), `Tasks` (`/tasks`), `Projects` (`/projects`), `Knowledge Vault` (`/vault`)
- **Connect**: `Chat` (`/chat`), `Team Presence` (`/team`), `Announcements` (`/announcements`), `Activity Feed` (`/activity`)
- **Analyze**: `Analytics` (`/analytics`), `Study Wellbeing` (`/wellbeing`), `Notifications` (`/notifications`)
- **System**: `Storage` (`/storage`), `Sync Center` (`/sync-center`), `Offline Downloads` (`/offline-downloads`), `Sync Diagnostics` (`/sync-diagnostics`), `AI Assistant` (`/assistant`)
- **Footer**: `Settings` (`/settings`)
