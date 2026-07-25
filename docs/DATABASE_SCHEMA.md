# Database Schema Documentation — Roost Academic

This document details the PostgreSQL database tables used by **Roost Academic** in Supabase, specifying column definitions, data types, relationships, indexes, and primary business logic purposes.

---

## 1. Entity Relationship Overview

```mermaid
erDiagram
    PROFILES ||--o{ STUDY_SESSIONS : "logs"
    PROFILES ||--o{ TODOS : "creates / assigned"
    PROFILES ||--o{ CALENDAR_EVENTS : "organizes"
    PROFILES ||--o{ VAULT_ITEMS : "uploads"
    PROFILES ||--o{ TEAM_ACTIVITIES : "triggers"
    PROFILES ||--o{ NOTIFICATIONS : "receives"
    STUDY_ACTIVITIES ||--o{ STUDY_SESSIONS : "categorizes"
```

---

## 2. Table Specifications

### A. `profiles`
- **Purpose**: Stores user profile details, avatars, and workspace membership.
- **Columns**:
  - `id` (`uuid`, PRIMARY KEY, FK to `auth.users.id`): Unique user identifier.
  - `full_name` (`text`): Member display name.
  - `avatar_url` (`text`, NULLABLE): URL to profile image asset.
  - `status` (`text`): Current status (`online`, `studying`, `break`, `offline`).
  - `subject` (`text`, NULLABLE): Active subject name when studying.
  - `today_hours` (`numeric`, DEFAULT `0`): Total focus hours logged today.
  - `updated_at` (`timestamptz`): Timestamp of last profile update.

---

### B. `study_sessions`
- **Purpose**: Logged study timer sessions for focus tracking and analytics.
- **Columns**:
  - `id` (`uuid`, PRIMARY KEY, DEFAULT `gen_random_uuid()`): Session ID.
  - `user_id` (`uuid`, FK to `profiles.id`): Member who completed the session.
  - `subject` (`text`): Academic subject name.
  - `started_at` (`timestamptz`): Session start time.
  - `ended_at` (`timestamptz`): Session end time.
  - `focus_seconds` (`integer`): Total active focus time in seconds.
  - `break_seconds` (`integer`, DEFAULT `0`): Total break time in seconds.
  - `activity_id` (`uuid`, NULLABLE, FK to `study_activities.id`): Linked subject/activity tag.
  - `notes` (`text`, NULLABLE): Session reflections or notes.
  - `created_at` (`timestamptz`, DEFAULT `now()`): Creation timestamp.

---

### C. `study_activities`
- **Purpose**: Subject and activity category tags (e.g., DSA, Machine Learning, GATE).
- **Columns**:
  - `id` (`uuid`, PRIMARY KEY, DEFAULT `gen_random_uuid()`): Activity ID.
  - `name` (`text`): Subject tag name.
  - `color` (`text`, NULLABLE): Accent color badge.
  - `created_at` (`timestamptz`, DEFAULT `now()`): Creation timestamp.

---

### D. `todos` (Tasks)
- **Purpose**: Team and personal task items with priorities and scopes.
- **Columns**:
  - `id` (`uuid`, PRIMARY KEY, DEFAULT `gen_random_uuid()`): Task ID.
  - `title` (`text`): Task summary.
  - `description` (`text`, NULLABLE): Detailed task description.
  - `status` (`text`): `todo`, `in_progress`, or `done`.
  - `priority` (`text`): `low`, `medium`, or `high`.
  - `scope` (`text`): `personal` or `team`.
  - `creator_id` (`uuid`, FK to `profiles.id`): Task author.
  - `assignee_id` (`uuid`, NULLABLE, FK to `profiles.id`): Assigned member.
  - `due_date` (`timestamptz`, NULLABLE): Task deadline.
  - `updated_at` (`timestamptz`): Last modification timestamp.

---

### E. `calendar_events`
- **Purpose**: Workspace events, exam schedules, and study meetups.
- **Columns**:
  - `id` (`uuid`, PRIMARY KEY, DEFAULT `gen_random_uuid()`): Event ID.
  - `title` (`text`): Event title.
  - `description` (`text`, NULLABLE): Event notes.
  - `start_time` (`timestamptz`): Event start datetime.
  - `end_time` (`timestamptz`): Event end datetime.
  - `event_type` (`text`): `exam`, `assignment`, `study_group`, `deadline`, or `other`.
  - `location` (`text`, NULLABLE): Physical room or meeting URL.
  - `visibility` (`text`): `personal` or `team`.
  - `created_by` (`uuid`, FK to `profiles.id`): Event organizer.
  - `updated_at` (`timestamptz`): Modification timestamp.

---

### F. `vault_items` (Vault Resources)
- **Purpose**: Knowledge Vault documents, links, and study materials.
- **Columns**:
  - `id` (`uuid`, PRIMARY KEY, DEFAULT `gen_random_uuid()`): Resource ID.
  - `title` (`text`): Resource title.
  - `kind` (`text`): `note`, `file`, `link`, `github`, or `youtube`.
  - `url` (`text`, NULLABLE): External URL or Supabase storage path.
  - `folder` (`text`, DEFAULT `'General'`): Vault category folder.
  - `file_size` (`bigint`, NULLABLE): File size in bytes.
  - `mime_type` (`text`, NULLABLE): Content MIME type.
  - `version` (`text`, DEFAULT `'1.0'`): Resource version tag.
  - `uploader_id` (`uuid`, FK to `profiles.id`): Uploader user ID.
  - `is_pinned` (`boolean`, DEFAULT `false`): Pinned flag.
  - `updated_at` (`timestamptz`): Modification timestamp.

---

### G. `team_activities`
- **Purpose**: Shared chronological activity stream events.
- **Columns**:
  - `id` (`uuid`, PRIMARY KEY, DEFAULT `gen_random_uuid()`): Activity entry ID.
  - `type` (`text`): Activity type (e.g. `study_session_started`, `task_completed`).
  - `user_id` (`uuid`, FK to `profiles.id`): User who performed action.
  - `user_name` (`text`): Display name snapshot.
  - `user_avatar` (`text`, NULLABLE): Avatar URL snapshot.
  - `description` (`text`): Human-readable activity text.
  - `entity_type` (`text`, NULLABLE): Entity name (`task`, `study_session`, etc.).
  - `entity_id` (`text`, NULLABLE): Target entity ID.
  - `created_at` (`timestamptz`, DEFAULT `now()`): Event timestamp.

---

### H. `notifications`
- **Purpose**: User alert notifications for tasks, reminders, and workspace updates.
- **Columns**:
  - `id` (`uuid`, PRIMARY KEY, DEFAULT `gen_random_uuid()`): Notification ID.
  - `user_id` (`uuid`, FK to `profiles.id`): Target recipient.
  - `type` (`text`): Notification type classification.
  - `title` (`text`): Alert title.
  - `description` (`text`): Alert message body.
  - `read` (`boolean`, DEFAULT `false`): Read flag.
  - `entity_type` (`text`, NULLABLE): Linked entity type.
  - `entity_id` (`text`, NULLABLE): Linked entity ID.
  - `created_at` (`timestamptz`, DEFAULT `now()`): Creation timestamp.
