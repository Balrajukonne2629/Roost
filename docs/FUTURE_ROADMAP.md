# Future Product Roadmap — Roost Academic

This document outlines the planned evolutionary releases for **Roost Academic**, detailing future enhancements while preserving the core Repository, Offline-First, and Service architecture.

---

## 📌 Release Milestones

```mermaid
timeline
    title Roost Academic Evolution Roadmap
    v1.0 : Production Release : Offline Repositories : Team Presence & Activity : Notification Center : Web Timer Notifications
    v1.1 : Storage Upgrades : IndexedDB Vault Storage : Native Push Notifications : Audio Focus Sounds
    v1.5 : Advanced Sync : Multi-Field Conflict Merger : Offline Search Indexing : Group Study Rooms
    v2.0 : Cross-Platform Mobile : Capacitor iOS/Android App : Native Timer Provider : End-to-End Encryption
```

---

## 🚀 Version Breakdown

### 📦 Release v1.1 (Near-Term Polish & Mobile Web)
- **IndexedDB Vault Adapter**: Implement `IndexedDBOfflineResourceAdapter` implementing `IOfflineResourceStorageAdapter` to eliminate LocalStorage 5MB quota restrictions for downloaded notes and PDFs.
- **Audio Focus Sounds**: Integrated ambient white noise / binaural beats player inside the Study Timer.
- **Push Notification Server Integration**: WebPush / FCM notification triggers for task assignments and workspace announcements.
- **Dark Mode Auto-Schedule**: Automatic dark/light theme switching based on local time or OS preference.

---

### 📦 Release v1.5 (Advanced Sync & Group Collaboration)
- **Interactive Multi-Field Conflict Merger**: Enhanced UI dialog in `/sync-diagnostics` allowing users to inspect field-by-field differences (e.g. title vs due date) during timestamp conflicts.
- **Offline Full-Text Search**: Client-side MiniSearch index over cached tasks, notes, and activity feeds for instant offline search queries.
- **Realtime Collaborative Voice Rooms**: WebRTC mesh voice rooms integrated into team study sessions.
- **Pomodoro Streak Rewards**: Gamified focus badges and streak heatmaps inside Study Wellbeing.

---

### 📦 Release v2.0 (Cross-Platform Mobile App)
- **Capacitor Mobile Build**: Package Roost Academic into native iOS and Android applications.
- **Native Timer Notification Provider**: Implement `NativeTimerNotificationProvider` implementing `ITimerNotificationProvider` for lock-screen controls and native Android Foreground Services.
- **End-to-End Encrypted Vault**: Client-side AES-GCM encryption for private notes and team resources before syncing to Supabase.
- **Calendar Subscriptions**: Export workspace events via standard iCal (`.ics`) feed integration.
