# Roost v1 — Phase Log

Tracks every phase completed in `Updated_Project`: files changed, live DB migrations, verification results, and skills used.

---

## M0: Foundation (`T-001`–`T-009`)
- **What changed:**
  - Scaffolded Vite + React 19 + TypeScript strict + TanStack Router & Query + Tailwind v4 ([package.json](../package.json), [vite.config.ts](../vite.config.ts), [tsconfig.json](../tsconfig.json), [eslint.config.js](../eslint.config.js)). Zero TanStack Start, Nitro, or Lovable packages.
  - Ported design tokens & pre-paint no-flash theme ([index.html](../index.html), [src/styles.css](../src/styles.css), [src/lib/theme.tsx](../src/lib/theme.tsx)).
  - Installed the 15 minimal shadcn primitives in `src/components/ui/` and mounted `<Toaster />` once in [__root.tsx](../src/routes/__root.tsx).
  - Built [ResponsiveSheet](../src/components/ui/responsive-sheet.tsx) (`vaul` mobile sheet + Radix Desktop dialog, `dvh`, sticky footer), [AppShell](../src/components/app-shell.tsx), [ErrorBoundary](../src/components/error-boundary.tsx), and [route-guard.ts](../src/lib/route-guard.ts).
  - Configured [supabase.ts](../src/lib/supabase.ts), [db-common.mjs](../scripts/db-common.mjs), [db-apply.mjs](../scripts/db-apply.mjs), and [db-verify.mjs](../scripts/db-verify.mjs).
  - Ported pure logic with explicit `nowMs` and `timeZone` arguments: [date-key.ts](../src/lib/date-key.ts), [session-lifecycle.ts](../src/lib/session-lifecycle.ts), [activity-normalization.ts](../src/lib/activity-normalization.ts), [recurrence.ts](../src/lib/recurrence.ts) (fixed sorted custom days + removed 500-iteration truncation).
  - Added Capacitor Android shell (`minSdkVersion = 26`) + [android-back.ts](../src/lib/android-back.ts).
- **Verification:** `npm test` (13/13), `npm run typecheck`, `npm run lint`, `npm run build`, `.\gradlew assembleDebug`, `npm run db:verify`.
- **Skills used:** `ponytail`, `ponytail-review`, `incremental-implementation`, `mobile-native`, `ask-sonner`, `test-driven-development`.

---

## M1: Auth & Teams (`T-101`–`T-108`)
- **What changed:**
  - Authored [DATABASE_DESIGN.md](DATABASE_DESIGN.md) and applied [0001_auth_and_teams.sql](../supabase/migrations/0001_auth_and_teams.sql) + [0002_fix_generate_join_code.sql](../supabase/migrations/0002_fix_generate_join_code.sql) (`profiles`, `teams`, `team_members`, `join_requests`, `invites`, non-recursive `SECURITY DEFINER` RLS helpers, atomic team RPCs).
  - Built two-user RLS harness ([test-rls-m1.mjs](../scripts/test-rls-m1.mjs)).
  - Built [use-auth.ts](../src/hooks/use-auth.ts), [use-profile.ts](../src/hooks/use-profile.ts), [use-team.ts](../src/hooks/use-team.ts) and routes [auth.tsx](../src/routes/auth.tsx), [profile.tsx](../src/routes/profile.tsx), [onboarding.tsx](../src/routes/onboarding.tsx), [team.tsx](../src/routes/team.tsx), [history.tsx](../src/routes/history.tsx).
- **What happened:** Live `test:rls` caught `gen_random_bytes` living in Supabase's `extensions` schema; added `0002_fix_generate_join_code.sql` using built-in `gen_random_uuid()` without editing `0001`.
- **Verification:** `npm test` (13/13), `npm run test:rls`, `npm run db:verify` (2 migrations), `typecheck`, `lint`, `build`.
- **Skills used:** `spec-driven-development`, `security-and-hardening`, `api-and-interface-design`, `test-driven-development`, `debugging-and-error-recovery`, `ponytail`, `ponytail-review`.

---

## M2: Timer, Sessions, Activities, Goals (`T-201`–`T-207`)
- **What changed:**
  - Applied [0003_timer_sessions_goals.sql](../supabase/migrations/0003_timer_sessions_goals.sql) (`activities`, `study_sessions` owner-only RLS, `session_events` team-visible presence, `goals` private, `team_goals`).
  - Extracted shared [rls-harness.mjs](../scripts/rls-harness.mjs) and added [test-rls-m2.mjs](../scripts/test-rls-m2.mjs).
  - Built pure [timer-machine.ts](../src/lib/timer-machine.ts), [goal-progress.ts](../src/lib/goal-progress.ts), [notifications.ts](../src/lib/notifications.ts), and hooks [use-timer.ts](../src/hooks/use-timer.ts), [use-sessions.ts](../src/hooks/use-sessions.ts), [use-activities.ts](../src/hooks/use-activities.ts), [use-goals.ts](../src/hooks/use-goals.ts).
  - Built [timer.tsx](../src/routes/timer.tsx), [sessions.tsx](../src/routes/sessions.tsx), and wired [history.tsx](../src/routes/history.tsx).
- **Verification:** `npm test` (18/18), `npm run test:rls` (M1+M2), `npm run db:verify` (3 migrations), `typecheck`, `lint`, `build`.
- **Skills used:** `test-driven-development`, `doubt-driven-development`, `security-and-hardening`, `ponytail`, `ponytail-review`, `incremental-implementation`.

---

## M3: Android Timer Widget (`R-WID`)
- **What changed:**
  - Built Kotlin widget store, alarm scheduler (with `canScheduleExactAlarms()` fallback), boot receiver, 4 `AppWidgetProvider`s (`RoostFocusWidget`, `RoostCurrentSessionWidget`, `RoostTodayWidget`, `RoostBreakdownWidget`), and Capacitor `RoostWidgetPlugin` (zero tokens/URLs/keys stored) in `android/app/src/main/java/com/roost/academic/widget/`.
  - Added adaptive light/dark widget resources in `android/app/src/main/res/`.
  - Added [widget-bridge.ts](../src/lib/widget-bridge.ts) and wired deterministic stop-queue draining into [use-timer.ts](../src/hooks/use-timer.ts).
- **What happened:** `@capacitor/local-notifications` required Java 21 toolchain while machine had JDK 24/25; added `foojay-resolver-convention` `1.0.0` in `android/settings.gradle` and fixed Kotlin nullable `JSArray` call.
- **Verification:** `npm test` (18/18), `typecheck`, `lint`, `build`, `npx cap sync android`, `.\gradlew assembleDebug` (`BUILD SUCCESSFUL`).
- **Skills used:** `mobile-native`, `doubt-driven-development`, `debugging-and-error-recovery`, `ponytail`, `ponytail-review`.

---

## M4: Wellbeing, Team Analytics, Hive Intelligence, Dashboard
- **What changed:**
  - Applied [0004_team_analytics_views.sql](../supabase/migrations/0004_team_analytics_views.sql) (`get_team_analytics_summary` & `get_team_activity_feed` server-side SQL RPCs).
  - Built [wellbeing.ts](../src/lib/wellbeing.ts), [hive-intelligence.ts](../src/lib/hive-intelligence.ts) (deterministic rules, fixes `B-027` today-vs-week), [use-team-analytics.ts](../src/hooks/use-team-analytics.ts), [analytics.tsx](../src/routes/analytics.tsx), [hive.tsx](../src/routes/hive.tsx), and updated [index.tsx](../src/routes/index.tsx) & [app-shell.tsx](../src/components/app-shell.tsx).
  - Added [test-rls-m4.mjs](../scripts/test-rls-m4.mjs) with 50-member × 90-day benchmark.
- **Verification:** `npm test` (21/21), `npm run test:rls` (M1+M2+M4, 50×90d benchmark ran in 143ms), `typecheck`, `lint`, `build`.
- **Skills used:** `performance-optimization`, `api-and-interface-design`, `test-driven-development`, `ponytail`, `ponytail-review`.

---

## M5: Tasks, Projects, Calendar
- **What changed:**
  - Applied [0005_tasks_projects_calendar.sql](../supabase/migrations/0005_tasks_projects_calendar.sql) (`projects`, `project_members`, `tasks`, `task_assignees`, `task_comments`, `calendar_events` + personal/team RLS).
  - Updated [database.types.ts](../src/lib/database.types.ts), created [use-tasks.ts](../src/hooks/use-tasks.ts) & [use-calendar.ts](../src/hooks/use-calendar.ts).
  - Built [tasks.tsx](../src/routes/tasks.tsx) (personal/team scope, priority, reorder, complete, delete) and [calendar.tsx](../src/routes/calendar.tsx) (recurrence expansion via `recurrence.ts`, single-occurrence skip, `ResponsiveSheet`).
  - Added [test-rls-m5.mjs](../scripts/test-rls-m5.mjs) verifying personal tasks and private events stay invisible to admins/teammates.
- **Skills used:** `security-and-hardening`, `frontend-ui-engineering`, `test-driven-development`, `ponytail`, `ponytail-review`.

---

## M6: Chat, Announcements, Vault, Notifications, Search
- **What changed:**
  - Applied [0006_chat_vault_notifs_search.sql](../supabase/migrations/0006_chat_vault_notifs_search.sql) (`chat_messages`, `chat_reactions`, `announcements`, `vault_items`, `notifications`, `notification_preferences`, `roost-vault` storage bucket + RLS, `search_team_items` SQL-ranked multi-word search).
  - Updated [database.types.ts](../src/lib/database.types.ts), created [use-chat.ts](../src/hooks/use-chat.ts), [use-vault.ts](../src/hooks/use-vault.ts), [use-notifications.ts](../src/hooks/use-notifications.ts), [use-search.ts](../src/hooks/use-search.ts) (cancels stale requests).
  - Updated [chat.tsx](../src/routes/chat.tsx) (Chat, Announcements, Vault, Search tabs), created [notifications.tsx](../src/routes/notifications.tsx), and updated [app-shell.tsx](../src/components/app-shell.tsx).
  - Added [test-rls-m6.mjs](../scripts/test-rls-m6.mjs) covering cross-team isolation and the 20-query SQL search test set (`R-SEARCH-05`).
- **Skills used:** `security-and-hardening`, `api-and-interface-design`, `test-driven-development`, `ponytail`, `ponytail-review`.

---

## M7: Settings, Updates, CSV Export, Polish
- **What changed:**
  - Added [csv-export.ts](../src/lib/csv-export.ts) (`O-6` RFC-4180 CSV escaping), [updates.ts](../src/lib/updates.ts) (`R-SET-02` semver check), and unit tests in [m7-utils.test.ts](../src/lib/__tests__/m7-utils.test.ts).
  - Added `changePassword` to [use-auth.ts](../src/hooks/use-auth.ts) and wired [settings.tsx](../src/routes/settings.tsx) (version & update badge, theme toggle, notification prefs link, CSV export, team link, password change, sign out).
- **Skills used:** `frontend-ui-engineering`, `test-driven-development`, `ponytail`, `ponytail-review`.

---

## M8: Offline Queue & Windows Tauri Desktop
- **What changed:**
  - Added user/team-partitioned offline queue [offline-queue.ts](../src/lib/offline-queue.ts) & [offline-queue.test.ts](../src/lib/__tests__/offline-queue.test.ts) (`R-OFF-01..02`, prevents cross-team/user leakage and never swallows errors).
  - Added Tauri v2 Windows desktop shell in `src-tauri/` ([Cargo.toml](../src-tauri/Cargo.toml), [tauri.conf.json](../src-tauri/tauri.conf.json), [build.rs](../src-tauri/build.rs), [main.rs](../src-tauri/src/main.rs)) with the 5 notification/platform commands (`notify_checkpoint`, `notify_cap`, `notify_calendar`, `notify_task_due`, `get_platform_info`) and signed updater config.
- **Skills used:** `security-and-hardening`, `test-driven-development`, `ponytail`, `ponytail-review`, `shipping-and-launch`.

---

## Mail System (`0007_email_logs.sql` + `send-email` Edge Function)
- **What changed:**
  - Applied [0007_email_logs.sql](../supabase/migrations/0007_email_logs.sql) (`email_logs` table with admin/recipient-only `SELECT` RLS; writes restricted to service role).
  - Built [send-email/index.ts](../supabase/functions/send-email/index.ts) (verifies caller JWT, checks team/admin role, sends via Gmail SMTP `smtp.gmail.com:465`, logs to `email_logs`).
  - Added [use-email.ts](../src/hooks/use-email.ts), wired invite emails in [team.tsx](../src/routes/team.tsx), documented setup for `roost.notifications@gmail.com` in [MAIL_SETUP.md](MAIL_SETUP.md), and added [test-rls-m7-mail.mjs](../scripts/test-rls-m7-mail.mjs).
- **Skills used:** `security-and-hardening`, `api-and-interface-design`, `ponytail`, `ponytail-review`.

---

## Scale Hardening (`0008_scale_indexes_storage.sql`)
- **What changed:**
  - Applied [0008_scale_indexes_storage.sql](../supabase/migrations/0008_scale_indexes_storage.sql): added 13 composite/lookup `btree` indexes (`tasks`, `chat_messages`, `calendar_events`, `vault_items`, `announcements`, `notifications`, `study_sessions`, `goals`, `projects`, `task_comments`, `task_assignees`, `invites`, `join_requests`) and 4 GIN `to_tsvector('simple', ...)` indexes matching `search_team_items` (`tasks`, `chat_messages`, `announcements`, `calendar_events`).
  - Hardened `roost-vault` (`file_size_limit = 10485760`, 11 allowed MIME types) and created private `avatars` bucket (`file_size_limit = 2097152`, `image/png`, `image/jpeg`, `image/webp`) with `{user_id}/{filename}` RLS using `(select auth.uid())` (`SELECT` own or `shares_team_with`, `INSERT`/`UPDATE`/`DELETE` own only).
  - Added [test-rls-m8.mjs](../scripts/test-rls-m8.mjs) and wired it into `npm run test:rls`.
- **Verification:** `npm run db:apply`, `npm run db:verify` (8 migrations), `npm run test:rls` (M1–M8), `npm run typecheck`, `npm run lint`, and rolled-back 200-team `EXPLAIN (ANALYZE, BUFFERS)` (`get_team_activity_feed` inner dropped from `4.156 ms` / `1931` buffers to `0.323 ms` / `146` buffers; `search_team_items` inner switched from `Seq Scan` to `Index Scan`).
- **Skills used:** `ponytail`.

---

## RLS InitPlan Hardening (`0009_rls_initplan.sql`)
- **What changed:**
  - Applied [0009_rls_initplan.sql](../supabase/migrations/0009_rls_initplan.sql): rewrote 44 policies across 20 tables (`public` + `storage.objects`) using `DROP POLICY` + `CREATE POLICY` per table to wrap `auth.uid()` in `(select auth.uid())`, and replaced the per-row `profiles` email subquery in `invites_select_admin_or_invitee` and `invites_decline_invitee` with `(select lower(auth.jwt() ->> 'email'))`.
- **Verification:** `npm run db:apply`, `npm run db:verify` (9 migrations), `pg_policies` before/after diff (`total=62, changed=44, bare_auth_uid_remaining=0`), JWT `email` claim vs `profiles.email` match (`true`), `npm run test:rls` (M1–M8 unchanged), and rolled-back 200-team `EXPLAIN (ANALYZE, BUFFERS)` (`6.110 ms`, `0.302 ms`, `0.965 ms`).
- **Skills used:** `ponytail`.

---

## Hook Pagination (`src/lib/pagination.ts` & `src/hooks/*`)
- **What changed:**
  - Added [pagination.ts](../src/lib/pagination.ts) (`getNextCursor`, `flattenPages`, `flattenChronologicalPages`, `defaultCalendarWindow`) and unit tests in [pagination.test.ts](../src/lib/__tests__/pagination.test.ts).
  - Paginated [use-sessions.ts](../src/hooks/use-sessions.ts) (page 30, `started_at` cursor, `useInfiniteQuery`), [use-tasks.ts](../src/hooks/use-tasks.ts) (open limit 100 by `position`, completed page 30 on demand), [use-calendar.ts](../src/hooks/use-calendar.ts) (visible window start/end), [use-vault.ts](../src/hooks/use-vault.ts) (page 30, `created_at` cursor), [use-chat.ts](../src/hooks/use-chat.ts) (newest 100 messages + "Load older" `created_at` cursor; announcements page 20), and [use-notifications.ts](../src/hooks/use-notifications.ts) (page 50, `created_at` cursor).
  - Wired Load more / Load older / Show completed / calendar window in [history.tsx](../src/routes/history.tsx), [tasks.tsx](../src/routes/tasks.tsx), [calendar.tsx](../src/routes/calendar.tsx), [chat.tsx](../src/routes/chat.tsx), and [notifications.tsx](../src/routes/notifications.tsx).
- **Verification:** `npm run typecheck`, `npm run lint`, `npm test` (11 files, 30 tests), `npm run build`, and live browser check with 200 seeded rows per list (0 boundary duplicates; test user/team cleaned up).
- **Skills used:** `ponytail`.

---

## Member Names & Private Avatars (`0010_profiles_avatar_path.sql`)
- **What changed:**
  - Applied [0010_profiles_avatar_path.sql](../supabase/migrations/0010_profiles_avatar_path.sql) (`profiles.avatar_path`) and updated [database.types.ts](../src/lib/database.types.ts).
  - Added [avatar.ts](../src/lib/avatar.ts) (`getInitials`, `resolveMemberDisplay`, canvas `resizeAvatarToWebp` max 512px / <2MB) + unit tests in [avatar.test.ts](../src/lib/__tests__/avatar.test.ts).
  - Added [use-team-profiles.ts](../src/hooks/use-team-profiles.ts) (single team-scoped fetch + 1h in-memory signed URL cache with expiry refresh + `"Former member"` fallback) and [member-badge.tsx](../src/components/member-badge.tsx).
  - Wired avatar upload in [profile.tsx](../src/routes/profile.tsx) (`{user_id}/avatar.webp` in private `avatars` bucket) and replaced all truncated UUIDs across [team.tsx](../src/routes/team.tsx), [chat.tsx](../src/routes/chat.tsx), [timer.tsx](../src/routes/timer.tsx), [index.tsx](../src/routes/index.tsx), [analytics.tsx](../src/routes/analytics.tsx), [tasks.tsx](../src/routes/tasks.tsx), and [onboarding.tsx](../src/routes/onboarding.tsx).
- **Verification:** `npm run db:apply` & `db:verify` (10 migrations), `npm run typecheck`, `npm run lint`, `npm test` (12 files, 33 tests), `npm run build`, `npm run test:rls` (M1–M8), and live 2-team browser check (signed `<img>` avatars, initials fallback, `"Former member"` fallback, cross-team isolation, 360px layout, 0 console/network errors; test data cleaned up).
- **Skills used:** `ponytail`.

---

## Pending Join Requests RPC (`0011_pending_join_requests_rpc.sql`)
- **What changed:**
  - Applied [0011_pending_join_requests_rpc.sql](../supabase/migrations/0011_pending_join_requests_rpc.sql): `SECURITY DEFINER` RPC `public.get_pending_join_requests(p_team_id)` (`set search_path = ''`, `(select auth.uid())`, `public.is_team_admin(p_team_id)`) returning only `(id, user_id, display_name, avatar_path, created_at)`.
  - Typed in [database.types.ts](../src/lib/database.types.ts), wired into [use-team.ts](../src/hooks/use-team.ts), and rendered with initials-only `MemberBadge` in [team.tsx](../src/routes/team.tsx) (no avatar fetch for non-teammates).
  - Confirmed [profile.tsx](../src/routes/profile.tsx) calls `clearSignedUrlCache()` after avatar upload.
  - Added non-admin, cross-team admin, and 5-column shape assertions to [test-rls-m1.mjs](../scripts/test-rls-m1.mjs).
- **Verification:** `npm run db:apply`, `npm run db:verify` (11 migrations), `npm run typecheck`, `npm run lint`, `npm test` (12 files, 33 tests), `npm run build`, `npm run test:rls` (M1–M8).
- **Skills used:** `ponytail`, `gravitas`.

---

## Tasks Depth (`0012_tasks_depth.sql` & `0013_fix_tasks_assignees_rls_recursion.sql`)
- **What changed:**
  - Applied [0012_tasks_depth.sql](../supabase/migrations/0012_tasks_depth.sql): added `tasks.parent_id` + `enforce_task_parent_integrity()` trigger (1-level subtasks, same `team_id` and `scope`), `projects_update_owner_or_admin` policy, and hardened `task_assignees_team` (team scope + same-team assignee) & `task_comments_team` (same-team task + personal scope isolation).
  - Applied [0013_fix_tasks_assignees_rls_recursion.sql](../supabase/migrations/0013_fix_tasks_assignees_rls_recursion.sql): added `SECURITY DEFINER` `public.is_task_assignee(uuid)` (`set search_path = ''`) to break `tasks` ↔ `task_assignees` RLS recursion caught during live browser subtask completion.
  - Added [tasks-depth.ts](../src/lib/tasks-depth.ts) + [tasks-depth.test.ts](../src/lib/__tests__/tasks-depth.test.ts), updated [database.types.ts](../src/lib/database.types.ts), [use-tasks.ts](../src/hooks/use-tasks.ts) (`useTaskComments` page 30, assignees, projects), and [tasks.tsx](../src/routes/tasks.tsx) (assignee multi-select, 1-level subtasks with `done/total` progress and no parent auto-complete, sticky-footer comments `ResponsiveSheet`, inline project create/rename with `"No project"` last).
  - Extended [test-rls-m5.mjs](../scripts/test-rls-m5.mjs) (cross-team assign/comment, personal task assign/comment, cross-team/cross-scope/2-level subtask, and subtask `UPDATE` recursion regression).
- **Verification:** `npm run db:verify` (13 migrations), `npm run typecheck`, `npm run lint`, `npm test` (13 files, 35 tests), `npm run build`, `npm run test:rls` (M1–M8), and live `360x800` 2-team browser check (inline project create/rename, assignee picker hidden on personal, `2/2` subtask progress without auto-completing parent, sticky comments footer visible when focused, 0 cross-team leaks, 0 errors; test data cleaned up).
- **Skills used:** `ponytail`, `gravitas`.

---

## Calendar Views & Local Reminders (No migration needed)
- **What changed:**
  - Verified `0005_tasks_projects_calendar.sql` already has `starts_at`, `ends_at`, `reminder_minutes`, `visibility`, and recurrence columns; no migration added.
  - Added [calendar-layout.ts](../src/lib/calendar-layout.ts) (`getZonedParts`, `getViewWindow`, `buildMonthGrid`, `buildWeekDays`, `getDaySegments` for midnight-crossing events, `layoutOverlappingSegments` for side-by-side placement) and [calendar-reminders.ts](../src/lib/calendar-reminders.ts) (`planCalendarReminders`: next 7 days, 10m default lead, respects `calendar_reminder` preference) + 6 unit tests in [calendar-layout.test.ts](../src/lib/__tests__/calendar-layout.test.ts).
  - Added [reminder-runner.ts](../src/lib/reminder-runner.ts) (`syncCalendarReminders` via `@capacitor/local-notifications` on Android and Tauri `notify_calendar` on desktop; cancels/reschedules on open, create, skip, and delete).
  - Updated [use-calendar.ts](../src/hooks/use-calendar.ts) (`reminderMinutes`) and [calendar.tsx](../src/routes/calendar.tsx) (Month/Week/Day switcher, Month default on desktop / Day on 360px, month-cell tap to Day, Team/Personal color + icon + badge, sticky-footer `ResponsiveSheet`).
- **Verification:** `npm run typecheck`, `npm run lint`, `npm test` (14 files, 41 tests), `npm run build`, `npm run test:rls` (M1–M8), and live `360x800` + `1280x800` 2-team browser check (side-by-side overlap, 0 personal/cross-team leaks, all 3 views with 0 horizontal overflow, sticky footer visible when focused; test data cleaned up).
- **Skills used:** `ponytail`, `gravitas`.

---

## Mail Policy, Atomic Quota & Auth Flows (`0014_mail_quota.sql`)
- **What changed:**
  - Wrote read-only [MAIL_AUDIT.md](MAIL_AUDIT.md) and operational guide [MAIL_POLICY.md](MAIL_POLICY.md) (dashboard steps, Resend/Brevo/SES free-tier comparison, `balrajukonne.cv` recommendation).
  - Applied [0014_mail_quota.sql](file:///c:/Roost%20Project/Updated_Project/supabase/migrations/0014_mail_quota.sql): `mail_quota` table (RLS enabled, `service_role` only) and atomic `consume_mail_quota(p_scope, p_key, p_limit)` (`INSERT ... ON CONFLICT DO UPDATE`, 7-day cleanup, `service_role` execute only).
  - Hardened `send-email` ([index.ts](../supabase/functions/send-email/index.ts), [policy.ts](../supabase/functions/send-email/policy.ts), [provider.ts](../supabase/functions/send-email/provider.ts)): `MAIL_ENABLED` kill switch, `type: "invite"` only, 24h dedupe, 5-scope atomic quota (`global` 100 / `user` 20 / `team` 20 / `recipient` 2 / `ip` 30), fail-closed on quota error, 70% global warning, no retries/refunds.
  - Updated [use-email.ts](../src/hooks/use-email.ts) & [team.tsx](../src/routes/team.tsx) so invites always save in-app even when mail is capped/disabled.
  - Added [password-flow.ts](../src/lib/password-flow.ts), [turnstile-box.tsx](../src/components/turnstile-box.tsx), and updated [use-auth.ts](../src/hooks/use-auth.ts), [auth.tsx](../src/routes/auth.tsx), [settings.tsx](../src/routes/settings.tsx) (min 8-char password, old-password verification + 5-failure lockout, 6-digit signup/recovery OTP, 60s resend cooldown, neutral reset message, `signOut({ scope: "others" })`, optional `VITE_CAPTCHA_SITE_KEY`).
  - Added [mail-policy.test.ts](../src/lib/__tests__/mail-policy.test.ts), [password-flow.test.ts](../src/lib/__tests__/password-flow.test.ts), and `mail_quota` RLS checks in [test-rls-m7-mail.mjs](../scripts/test-rls-m7-mail.mjs) (0 real sends).
- **Verification:** `npm run db:apply`, `npm run db:verify` (14 migrations), `npm run typecheck`, `npm run lint`, `npm test` (16 files, 51 tests), `npm run build`, `npm run test:rls` (M1–M8).
- **Skills used:** `ponytail`.

---

## Branding & Mail Templates (No real mail sent, `MAIL_ENABLED` untouched)
- **What changed:**
  - Ported branding assets from old repo to [public/](../public/) (`favicon.ico`, `roost-logo-2x.png` 96×96, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`, `manifest.webmanifest`), wired icons/manifest in [index.html](../index.html), and copied Android launcher icons + splash screens into `android/app/src/main/res/` (Tauri icons in `src-tauri/icons/` already matched).
  - Added [roost-logo.tsx](../src/components/roost-logo.tsx) in [app-shell.tsx](../src/components/app-shell.tsx) and CSS-keyframed [app-launch-screen.tsx](../src/components/app-launch-screen.tsx) in [__root.tsx](../src/routes/__root.tsx) & [styles.css](../src/styles.css) (plays once per session, tap/key skippable, <2s, `prefers-reduced-motion` support, zero `framer-motion`).
  - Added the 3 HTML + TXT mail templates (`signup-otp`, `reset-otp`, `team-invite`) + HTML-escaping renderer [render.ts](../supabase/templates/render.ts), wired into `send-email` ([index.ts](../supabase/functions/send-email/index.ts), [policy.ts](../supabase/functions/send-email/policy.ts), [provider.ts](../supabase/functions/send-email/provider.ts)).
  - Added `npm run mail:preview` ([mail-preview.mjs](../scripts/mail-preview.mjs), outputs to gitignored `.mail-preview/`), XSS/snapshot tests in [mail-templates.test.ts](../src/lib/__tests__/mail-templates.test.ts), and [MAIL_TEMPLATES.md](MAIL_TEMPLATES.md).
- **Verification:** `npm run mail:preview`, `npm run typecheck`, `npm run lint`, `npm test` (17 files, 53 tests, 1 snapshot), `npm run build`, `npm run test:rls` (M1–M8).
- **Skills used:** `ponytail`.

---

## `send-email` Hardening (`SECURITY_AUDIT` #1 & #10, 0 real sends, `MAIL_ENABLED` untouched)
- **What changed:**
  - Moved `docs/SECURITY_AUDIT.md` into [SECURITY_AUDIT.md](SECURITY_AUDIT.md).
  - Hardened [policy.ts](../supabase/functions/send-email/policy.ts) & [index.ts](../supabase/functions/send-email/index.ts): strict `{ invite_id }` UUID-only body (rejects extra/forged fields), loads invite/team/inviter via `service_role` (pending, unexpired, non-deleted team), verifies caller is team admin via JWT, renders `subject`/`html`/`text` server-side via [render.ts](../supabase/templates/render.ts) with HTML escaping.
  - Fixed `email_logs` template to `'team_invite'` (matches `0007` `CHECK` constraint, no `0015` migration needed), made `createEmailLog` fail-closed before `provider.send` (updates to `'failed'` on provider error), and fixed 24h dedupe against `email_logs`.
  - Restricted CORS via `ALLOWED_ORIGINS` env + Capacitor/Tauri origins (removed `"*"`), returned generic client error messages (details in `console.error` only), and used platform-set `cf-connecting-ip` / `x-real-ip` (ignoring spoofable `x-forwarded-for`).
  - Updated [use-email.ts](../src/hooks/use-email.ts) and [team.tsx](../src/routes/team.tsx) to send `{ invite_id }`.
  - Updated [mail-policy.test.ts](../src/lib/__tests__/mail-policy.test.ts) (9 tests) and added rolled-back real-DB integration tests with mocked transport in [test-rls-m7-mail.mjs](../scripts/test-rls-m7-mail.mjs).
- **Verification:** `npm run typecheck`, `npm run lint`, `npm test` (17 files, 55 tests), `npm run build`, `npm run test:rls` (M1–M8).
- **Skills used:** `ponytail`, `security-and-hardening`, `test-driven-development`.

---

## Team Live Status (`0015_live_status.sql`)
- **What changed:**
  - Applied [0015_live_status.sql](../supabase/migrations/0015_live_status.sql): `live_status` table (`user_id` PK, `team_id`, `state`, `activity_id`, `activity_name`, `state_since`, `updated_at`), immutable `user_id`/`team_id` + `activities.name` copy trigger, `team_members` `AFTER DELETE` cleanup trigger, team-scoped RLS, `supabase_realtime` publication, and owner-only `SELECT` on `session_events`.
  - Added [live-status.ts](../src/lib/live-status.ts) (`resolveLiveState`, `sortLiveStatusRows`, `formatLiveElapsed`), [live-status.test.ts](../src/lib/__tests__/live-status.test.ts) (4 tests), [use-live-status.ts](../src/hooks/use-live-status.ts) (1 query + 1 team-filtered realtime channel, client-side elapsed tick), and [live-status.tsx](../src/components/live-status.tsx) (`LiveStatusChip`, `LiveStatusRowItem`, `LiveStatusList`).
  - Updated [database.types.ts](../src/lib/database.types.ts), [use-timer.ts](../src/hooks/use-timer.ts) (writes `live_status` on state changes + 120s heartbeat while running + `visibilitychange`/`pagehide`, removed `session_events` team subscription), [index.tsx](../src/routes/index.tsx) ("Team now"), [timer.tsx](../src/routes/timer.tsx) ("Team presence"), and [team.tsx](../src/routes/team.tsx) ("Live status").
  - Updated [test-rls-m2.mjs](../scripts/test-rls-m2.mjs) for owner-only `session_events` and `live_status` RLS + leave-team cleanup.
- **Verification:** `npm run db:apply`, `npm run db:verify` (15 migrations), `npm run typecheck`, `npm run lint` (0 warnings), `npm test` (18 files, 59 tests), `npm run build`, `npm run test:rls` (M1–M8).
- **Skills used:** `ponytail`, `security-and-hardening`, `test-driven-development`, `frontend-ui-engineering`.

---

## Live Status UI Verification & `0016_live_status_replica_identity.sql`
- **What changed:**
  - Confirmed `paused` state is never written by the client; removed `paused` from [live-status.ts](../src/lib/live-status.ts), [live-status.tsx](../src/components/live-status.tsx), and [live-status.test.ts](../src/lib/__tests__/live-status.test.ts) (`'paused'` remains reserved in `0015_live_status.sql`).
  - Added loading skeletons & error state to [live-status.tsx](../src/components/live-status.tsx) & [use-live-status.ts](../src/hooks/use-live-status.ts), aligned chips with `src/styles.css` status tokens.
  - Live browser test caught that `team_id`-filtered Realtime `DELETE` events did not deliver under default replica identity; applied [0016_live_status_replica_identity.sql](../supabase/migrations/0016_live_status_replica_identity.sql) (`ALTER TABLE public.live_status REPLICA IDENTITY FULL;`), after which removing a member deleted their row live without reload.
  - Saved 12 authenticated screenshots (`360px` & `1280px` × light & dark × `/`, `/timer`, `/team`) in `docs/screens/live-status-*.png` and cleaned up all 5 temp users / 2 teams.
- **Verification:** `npm run db:apply`, `npm run db:verify` (16 migrations), `npm run typecheck`, `npm run lint`, `npm test` (18 files, 59 tests), `npm run build`, `npm run test:rls` (M1–M8), live 2-team browser check (realtime update, re-sort, client-side tick, live removal, Team B isolation across UI & network payloads, 0 overflow at 360/768/1280px).
- **Skills used:** `ponytail`, `frontend-ui-engineering`, `debugging-and-error-recovery`, `security-and-hardening`.

---

## Batch 1 Security Hardening (`0017_security_hardening.sql` — Local DB Only, NOT Applied to Live)
- **What changed:**
  - Added [0017_security_hardening.sql](../supabase/migrations/0017_security_hardening.sql) (migrations `0001`–`0016` untouched) covering deep-audit items `#1`, `#2`, `#3`, `#19`, `#20`, `#21`, `#22`:
    - `#1`: Explicit `WITH CHECK (... AND is_team_member(team_id))` on `announcements`, `calendar_events`, `study_sessions`, `vault_items`, `projects`, `tasks` UPDATE policies; shared `prevent_team_id_change()` trigger; `enforce_task_immutable_fields()` trigger (rejects `team_id` change, `scope` `team -> personal`, and non-owner `creator_id` change).
    - `#2`: `prevent_profile_email_edit()` trigger blocking direct `profiles.email` edits for `authenticated`/`anon`, `on_auth_user_email_updated` sync trigger on `auth.users`, and `accept_invite` switched to case-insensitive `auth.jwt() ->> 'email'`.
    - `#3`: `soft_delete_team` locks team row `FOR UPDATE` and deletes `team_members` rows; one-time cleanup removes `team_members` rows for already soft-deleted teams.
    - `#19`: Split `task_comments_team` into 4 policies (author edit; author or team-task admin delete) and `task_assignees_team` into 4 policies (team members select; task creator, team admin, or existing assignee manages assignees).
    - `#20`: `accept_invite` checks `teams.deleted_at IS NULL` (`for share`).
    - `#21`: `set_member_role`, `remove_team_member`, and `leave_team` lock the team row `FOR UPDATE` and verify admin/membership under lock.
    - `#22`: Added `public.safe_uuid(text)` (canonical UUID regex + `CASE WHEN`) and updated `roost-vault` `storage.objects` policies to deny instead of throwing `22P02` (and require `is_team_member` on delete).
  - Upgraded [rls-harness.mjs](../scripts/rls-harness.mjs) (`asUser` sets JWT `email` claim; `expectThrows` asserts `code`/`message`), deduplicated [test-rls-m1.mjs](../scripts/test-rls-m1.mjs) to reuse `rls-harness.mjs`, added [test-rls-security-0017.mjs](../scripts/test-rls-security-0017.mjs) (including 2-connection concurrency tests), and wired it into `npm run test:rls` in [package.json](../package.json).
  - Updated [SECURITY_AUDIT.md](SECURITY_AUDIT.md).
- **Verification (local disposable Postgres 16 container ONLY — NOT live Supabase):**
  - Pre-fix `test-rls-security-0017.mjs`: 19 failed (reproduced `#1c`, `#1a2`, `#1h`, `#1i`, `#1j`, `#1k`, `#2a`, `#2b`, `#2d`, `#3a`, `#19a2`, `#19d`, `#20a`, `#21a`, `#21b`, `#21c`, `#22a`).
  - `npm run db:apply` (local): `Applied 0017_security_hardening.sql`.
  - `npm run db:verify` (local): `Verified 17 migration(s) match live database.`
  - `test-rls-security-0017.mjs` (local): 28/28 passed (exit 0).
  - `test-rls-m1`, `m2`, `m4`, `m5`, `m6`, `m7-mail` (local): passed. `test-rls-m8` sections 1–6 (local DB): passed; section 7 requires live Supabase HTTP Storage API (not run against local container; PowerShell `$env:VITE_SUPABASE_URL = ''` deleted the var so `process.loadEnvFile` hit live Auth signup before failing on `Email not confirmed`).
- **Skills used:** `gravitas`, `ponytail`, `test-driven-development`, `security-and-hardening`.

---

## Client Batch 2: Privacy & Safety Fixes (No migration)
- **What changed:**
  - `#0` Safety guard: added `assertLocalUrl()` (with module-load guard) in [rls-harness.mjs](../scripts/rls-harness.mjs) refusing missing or non-local `SUPABASE_DB_URL` unless `ALLOW_REMOTE=1`, and updated [test-rls-m8.mjs](../scripts/test-rls-m8.mjs) to drop silent `process.loadEnvFile(".env")` and guard `VITE_SUPABASE_URL`.
  - `#4` + `#29` Auth cache clear & `getSession()` hardening: added `handleAuthSessionChange()` in [use-auth.ts](../src/hooks/use-auth.ts) clearing `queryClient` and `clearSignedUrlCache()` on `SIGNED_OUT` and user-ID switch (plus inside `signOut()`), added `.catch()` + unmount guard to `getSession()`, and added `userId` to per-user/team `queryKey`s in [use-tasks.ts](../src/hooks/use-tasks.ts), [use-calendar.ts](../src/hooks/use-calendar.ts), [use-team.ts](../src/hooks/use-team.ts), and [use-team-profiles.ts](../src/hooks/use-team-profiles.ts) (6 route callers updated).
  - `#6` `myInvitesQuery` gating: added `shouldFetchMyInvites()` in [use-team.ts](../src/hooks/use-team.ts) requiring `membershipQuery.isSuccess && !teamId && email`, added escaped lowercase `.ilike("email", ...)` + exact lowercase client filter, and included `userId` in `queryKey`.
  - `#7` Widget pending stop ownership: added `user_id`/`team_id` to `WidgetPendingStop` and `pendingStopMatchesOwner()` in [widget-bridge.ts](../src/lib/widget-bridge.ts); [use-timer.ts](../src/hooks/use-timer.ts) passes `{ userId, teamId }` on sync and drain (mismatched stops stay queued and warn); Kotlin [RoostWidgetPlugin.kt](../android/app/src/main/java/com/roost/academic/widget/RoostWidgetPlugin.kt) and [RoostWidgetStore.kt](../android/app/src/main/java/com/roost/academic/widget/RoostWidgetStore.kt) persist `owner_user_id`/`owner_team_id` and stamp queued stops.
  - `#8` Safe URL helper: added [safe-url.ts](../src/lib/safe-url.ts) (`parseSafeHttpUrl`, `openSafeExternalUrl` allowing only `http:`/`https:`) and wired it into [use-vault.ts](../src/hooks/use-vault.ts) (create + open), [chat.tsx](../src/routes/chat.tsx) (vault link form), and [settings.tsx](../src/routes/settings.tsx) (manifest URL + download button).
  - `#34` Team cache reset/invalidation: added `TEAM_SCOPED_QUERY_ROOTS` (19 roots) and `resetTeamCaches()` in [use-team.ts](../src/hooks/use-team.ts) (`remove` on `leaveTeam`/`softDeleteTeam`, `invalidate` on join/switch/other mutations, plus `clearSignedUrlCache()`).
  - Added TDD unit tests in [batch2-safety.test.ts](../src/lib/__tests__/batch2-safety.test.ts) (red before impl, green after).
- **Skills used:** `gravitas`, `ponytail`, `ponytail-review`, `test-driven-development`, `security-and-hardening`.









