# Roost v1 — Read-Only Scale Audit (`jdfcbineunbxugyaddsc`)

**Date:** 2026-12-07  
**Scope:** Live Supabase DB (`jdfcbineunbxugyaddsc`), Migrations `0001`–`0007`, and `src/hooks/*.ts`.  
**Rules followed:** Read-only audit; no migrations, no fixes, and no seed data left behind (`ROLLBACK` verified).

---

## Executive Summary & Findings Table

| Finding | Severity | Evidence | Proposed Fix | Effort |
|---|---|---|---|---|
| Missing `team_id` / composite indexes on 10 team-scoped tables (`tasks`, `chat_messages`, `calendar_events`, `vault_items`, `announcements`, `projects`, `goals`, `invites`, `join_requests`, `task_comments`) and `notifications(user_id, created_at DESC)` | **High** | `pg_indexes` shows only `pkey` on `tasks`, `chat_messages`, `calendar_events`, `vault_items`, `announcements`, `projects`, `goals`, `notifications`, `task_comments`; `EXPLAIN ANALYZE` on `search_team_items` did `Seq Scan` on `tasks` (`1991` filtered) and `chat_messages` (`3981` filtered). | Add `(team_id, created_at DESC)` / `(team_id, position)` / `(user_id, created_at DESC)` btree indexes + GIN `to_tsvector` indexes for search. | **S** |
| Unbounded `select("*")` in 6 hooks (`use-sessions`, `use-tasks`, `use-calendar`, `use-vault`, `use-chat` announcements, `use-activities`) | **High** | `Select-String` on `src/hooks/*.ts` shows only `use-chat.ts` (`limit(100)`) and `use-notifications.ts` (`limit(50)`) have `.limit()`. All others fetch entire history/tables. | Add `.range(from, to)` or cursor pagination (`.lt("started_at", cursor).limit(30)`) to all list hooks. | **M** |
| RLS policies call `auth.uid()` directly (not `(select auth.uid())`) and `invites` runs per-row `profiles` subquery | **Med** | `pg_policies` shows `(auth.uid() = ...)` across 20+ policies and `(SELECT p.email FROM profiles p WHERE p.id = auth.uid())` in `invites_select_admin_or_invitee` & `invites_decline_invitee`. | Wrap `(select auth.uid())` in initPlan form across policies; move invite email lookup into a `STABLE` helper or JWT email claim. | **S** |
| `get_team_analytics_summary` & `get_team_activity_feed` hit `Seq Scan on profiles` and `Sort` on `ended_at` | **Med** | `EXPLAIN ANALYZE` on 360k sessions: `Seq Scan on profiles p (rows=4001)` in both; `get_team_activity_feed` sorted 1,800 rows (`top-N heapsort`) instead of index scan on `(team_id, ended_at DESC)`. `get_team_analytics_summary` p95 = `498.34ms`. | Add `study_sessions(team_id, ended_at DESC)` index; filter `profiles` by `team_members` first or use `Lateral` / `Nested Loop`; add daily rollup table past ~500k rows. | **M** |
| Missing `avatars` storage bucket and no `file_size_limit` / `allowed_mime_types` on `roost-vault` | **Low** | `storage.buckets` has only `roost-vault` (`public: false`, `file_size_limit: null`, `allowed_mime_types: null`). `avatars` bucket is missing. | Set `file_size_limit` (e.g. `10485760` = 10 MB) & MIME allowlist on `roost-vault`; add `avatars` bucket with user-folder RLS. | **S** |

---

## Top 5 Fixes in Order

1. **Add missing btree + GIN indexes** (`tasks(team_id, position)`, `chat_messages(team_id, created_at DESC)`, `calendar_events(team_id, starts_at)`, `vault_items(team_id, created_at DESC)`, `announcements(team_id, created_at DESC)`, `notifications(user_id, created_at DESC)`, `study_sessions(team_id, ended_at DESC)`, and GIN `to_tsvector` for `search_team_items`).
2. **Paginate unbounded hooks** (`use-sessions`, `use-tasks`, `use-calendar`, `use-vault`, `use-chat` announcements) with cursor/range limits.
3. **Wrap `(select auth.uid())` in RLS policies** and replace per-row `profiles` subquery on `invites` with `auth.jwt() ->> 'email'` or a `STABLE` helper.
4. **Harden Storage buckets**: set `file_size_limit` & `allowed_mime_types` on `roost-vault`, and create the `avatars` bucket with `{user_id}/...` RLS.
5. **Add `daily_team_rollups` materialized/incremental table** once `study_sessions` exceeds ~500k rows (`get_team_analytics_summary` p95 already reaches `498.34ms` at 360k rows).

---

## 1. Indexes

### Proof (`information_schema.columns` + `pg_indexes`)
Command:
```powershell
# Queried information_schema.columns (team_id, user_id, created_at, started_at) and pg_indexes
```
Observed columns & existing indexes on `public`:

| Table | Audited Columns | Existing Indexes | Missing Index Flag |
|---|---|---|---|
| `activities` | `created_at, team_id, user_id` | `activities_pkey`, `activities_team_id_normalized_key_key (team_id, normalized_key)` | None for current queries |
| `announcements` | `created_at, team_id` | `announcements_pkey` | **Missing** `(team_id, created_at DESC)` |
| `calendar_events` | `created_at, team_id` | `calendar_events_pkey` | **Missing** `(team_id, starts_at)` |
| `chat_messages` | `created_at, team_id, user_id` | `chat_messages_pkey` | **Missing** `(team_id, created_at DESC)` + GIN text |
| `chat_reactions` | `user_id` | `chat_reactions_pkey (message_id, user_id, emoji)` | OK (`message_id` leading) |
| `email_logs` | `created_at, team_id, user_id` | `email_logs_pkey`, `email_logs_team_created_idx (team_id, created_at DESC)` | Optional `(user_id, created_at DESC)` |
| `goals` | `created_at, team_id, user_id` | `goals_pkey` | **Missing** `(user_id, created_at DESC)` |
| `invites` | `created_at, team_id` | `invites_pkey`, `invites_one_pending_per_team_email` (partial `status='pending'`) | **Missing** `(lower(email))` for invitee lookup |
| `join_requests` | `created_at, team_id, user_id` | `join_requests_pkey`, `join_requests_one_pending_per_user` (partial) | **Missing** `(team_id, status, created_at)` for admin queue |
| `notification_preferences` | `user_id` | `notification_preferences_pkey (user_id, type)` | OK (`user_id` leading) |
| `notifications` | `created_at, team_id, user_id` | `notifications_pkey` | **Missing** `(user_id, created_at DESC)` |
| `profiles` | `created_at` | `profiles_pkey (id)` | OK for PK lookups |
| `project_members` | `user_id` | `project_members_pkey (project_id, user_id)` | Optional `(user_id)` |
| `projects` | `created_at, team_id` | `projects_pkey` | **Missing** `(team_id)` |
| `session_events` | `team_id, user_id` | `session_events_pkey`, `(session_id, seq)`, `(team_id, occurred_at DESC)`, `(user_id, occurred_at DESC)` | OK |
| `study_sessions` | `created_at, started_at, team_id, user_id` | `study_sessions_pkey`, `(team_id, started_at DESC)`, `(user_id, started_at DESC)` | **Missing** `(team_id, ended_at DESC)` for `get_team_activity_feed` |
| `task_assignees` | `user_id` | `task_assignees_pkey (task_id, user_id)` | **Missing** `(user_id, task_id)` for RLS `EXISTS` in `tasks_update_owner_admin_or_assignee` |
| `task_comments` | `created_at, team_id, user_id` | `task_comments_pkey` | **Missing** `(task_id, created_at)` |
| `tasks` | `created_at, team_id` | `tasks_pkey` | **Missing** `(team_id, position, created_at DESC)` + GIN text |
| `team_goals` | `team_id` | `team_goals_pkey`, `team_goals_team_id_key (team_id)` | OK |
| `team_members` | `team_id, user_id` | `team_members_pkey (team_id, user_id)`, `team_members_user_id_key (user_id)` | OK |
| `teams` | `created_at` | `teams_pkey`, `teams_join_code_key`, `teams_slug_key` | OK |
| `vault_items` | `created_at, team_id` | `vault_items_pkey` | **Missing** `(team_id, created_at DESC)` |

---

## 2. RLS Cost

### Helper Functions (`pg_proc`)
- `is_team_member(uuid)`: `provolatile = 's'` (**STABLE**), `prosecdef = true`
- `is_team_admin(uuid)`: `provolatile = 's'` (**STABLE**), `prosecdef = true`
- `shares_team_with(uuid)`: `provolatile = 's'` (**STABLE**), `prosecdef = true`

### Policy Evaluation Findings (`pg_policies`)
- **`auth.uid()` vs `(select auth.uid())`:** Every policy in `0001`–`0007` calls `auth.uid()` directly (e.g., `auth.uid() = user_id`, `creator_id = auth.uid()`, `author_id = auth.uid()`), not `(select auth.uid())`. Wrapping in `(select auth.uid())` allows Postgres to cache the initPlan once per statement instead of per row.
- **Per-row subquery policies flagged:**
  1. `invites_select_admin_or_invitee` & `invites_decline_invitee`: `(lower(email) = lower(COALESCE((SELECT p.email FROM profiles p WHERE p.id = auth.uid()), '')))`
  2. `tasks_update_owner_admin_or_assignee`: `(EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.task_id = tasks.id AND ta.user_id = auth.uid()))`
  3. `chat_reactions_team`: `(EXISTS (SELECT 1 FROM chat_messages m WHERE m.id = chat_reactions.message_id AND is_team_member(m.team_id)))`
  4. `project_members_*` & `task_assignees_team`: `EXISTS` join back to `projects` / `tasks`.

---

## 3. Query Plans (200 Teams × 20 Members × 90 Days, `ROLLBACK`)

Seeded inside a single rolled-back transaction: `4,000` users/profiles, `200` teams, `4,000` `team_members`, `360,000` `study_sessions`, `2,000` `tasks`, `4,000` `chat_messages` (`Seeded ... in 31164ms`, `Rolled back cleanly`).

### Measured RPC Latencies (10 runs each as authenticated Team 1 admin)
```text
get_team_analytics_summary: p50=143.87ms p95=498.34ms rows=1
get_team_activity_feed: p50=132.88ms p95=137.41ms rows=20
search_team_items: p50=131.02ms p95=165.57ms rows=10
```

### `EXPLAIN (ANALYZE, BUFFERS)` Proof (Inner Queries)
- **`get_team_analytics_summary` inner 90d team scan:**
  - `Bitmap Index Scan on study_sessions_team_started_idx` (`actual time=0.070..0.070 rows=1800`)
  - `Seq Scan on profiles p` (`rows=4001`, `actual time=0.011..0.610`) — **seq scan on all profiles**
  - `Execution Time: 2.806 ms` (total RPC `p50=143.87ms`, `p95=498.34ms` due to 6 CTEs + network round-trip).
- **`get_team_activity_feed` inner union:**
  - `Bitmap Index Scan on study_sessions_team_started_idx` (`rows=1800`) + `Sort (top-N heapsort, Sort Key: s.ended_at DESC)`
  - `Seq Scan on profiles p` (`rows=4001`)
  - `Execution Time: 2.546 ms` (RPC `p50=132.88ms`, `p95=137.41ms`).
- **`search_team_items` inner tasks + chat scan:**
  - `Seq Scan on tasks t` (`Rows Removed by Filter: 1991`, `rows=10`)
  - `Seq Scan on chat_messages cm` (`Rows Removed by Filter: 3981`, `rows=20`)
  - `Execution Time: 5.795 ms` (RPC `p50=131.02ms`, `p95=165.57ms`).

---

## 4. Pagination (`src/hooks/*.ts`)

Command: `Select-String -Path "src\hooks\*.ts" -Pattern "\.from\(|\.limit\(|\.range\(|\.channel\(|\.on\(|subscribe"`

| Hook | Query | Limit / Range | Mode | Flag |
|---|---|---|---|---|
| `use-chat.ts` | `chat_messages` | `.limit(100)` | Fixed cap (no cursor) | Med (cannot load older >100) |
| `use-chat.ts` | `announcements` | **None** | Unbounded | **Flagged (unbounded)** |
| `use-notifications.ts` | `notifications` | `.limit(50)` | Fixed cap (no cursor) | Low |
| `use-sessions.ts` | `study_sessions` | **None** | Unbounded | **Flagged (unbounded)** |
| `use-tasks.ts` | `tasks` | **None** | Unbounded | **Flagged (unbounded)** |
| `use-calendar.ts` | `calendar_events` | **None** | Unbounded | **Flagged (unbounded)** |
| `use-vault.ts` | `vault_items` | **None** | Unbounded | **Flagged (unbounded)** |
| `use-activities.ts` | `activities` | **None** | Unbounded | **Flagged (unbounded)** |
| `use-team-analytics.ts` | `get_team_activity_feed` | `p_limit: 20` | RPC limit | OK |
| `use-timer.ts` | `session_events` | `.gte("occurred_at", 12h ago)` | Time-bounded | OK |

---

## 5. Realtime

Every `.channel()` / `.subscribe()` call in `src/hooks/*.ts`:
1. `src/hooks/use-chat.ts:41-47` → `.channel(\`chat-${teamId}\`)` with `filter: \`team_id=eq.${teamId}\`` — **Filtered by `team_id` (OK)**.
2. `src/hooks/use-timer.ts:46-59` → `.channel(\`presence-events-${teamId}\`)` with `filter: \`team_id=eq.${teamId}\`` — **Filtered by `team_id` (OK)**.

No unfiltered Realtime subscriptions exist.

---

## 6. Storage (`storage.buckets` & `pg_policies`)

- **Buckets present:** `roost-vault` (`public: false`, `file_size_limit: null`, `allowed_mime_types: null`).
- **Missing bucket:** `avatars` bucket does not exist (`profiles.avatar_url` currently stores external URLs only).
- **Path convention (`roost-vault`):** `{team_id}/{user_id}/{timestamp}-{filename}` (enforced in `use-vault.ts` and `storage.objects` policies).
- **RLS on `storage.objects`:**
  - `vault_storage_select_team`: `bucket_id = 'roost-vault' AND is_team_member((storage.foldername(name))[1]::uuid)`
  - `vault_storage_insert_own`: `bucket_id = 'roost-vault' AND is_team_member(...) AND foldername[2] = auth.uid()::text`
  - `vault_storage_delete_own_or_admin`: `bucket_id = 'roost-vault' AND (foldername[2] = auth.uid()::text OR is_team_admin(...))`
- **Limits:** `file_size_limit` and `allowed_mime_types` are both `null` (unrestricted).

---

## 7. Growth Estimate (1 Team of 20 Active Members / Month)

| Table | Assumption (20 active members × 30 days) | Est. Rows / Month | Rollup Priority |
|---|---|---|---|
| `session_events` | 2 sessions/day × 4 events avg (start, break, resume, stop) | **~4,800** | **1st (prune/archive >30d)** |
| `study_sessions` | 2 sessions/member/day × 30 days | **~1,200** | **2nd (`daily_team_rollups`)** |
| `chat_messages` | 15 messages/member/day × 30 days | **~9,000** | Cursor pagination + archive |
| `notifications` | 5 notifications/member/day × 30 days | **~3,000** | Auto-prune read >60d |
| `tasks` + `task_comments` | 20 tasks + 60 comments/week | **~320** | Low |
| `calendar_events` | 15 events/week | **~60** | Low |
| `vault_items` | 20 items/month | **~20** | Low |
| `email_logs` | 10 invites/month | **~10** | Low |

---

## What Could NOT Be Verified

1. **Production cold-cache disk I/O:** The 360k-row `EXPLAIN ANALYZE` ran inside one transaction where newly inserted pages were warm in `shared_buffers` (`shared hit`), so cold-disk read latency under concurrent multi-tenant load was not measured.
2. **Concurrent Realtime fan-out:** WebSocket connection & broadcast throughput for 200+ simultaneous teams was not load-tested.
3. **Storage upload limits in practice:** Default Supabase project-level max upload size (outside `storage.buckets.file_size_limit`) was not tested with a large binary upload.
