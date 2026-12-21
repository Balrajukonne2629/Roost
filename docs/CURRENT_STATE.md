# Roost takeover · 19 December 2026

## Task 4 — Session breaks and ownership

The timer uses one interruption event, `break`. There is no `pause` event. An open break ends the session at exactly two hours. Even if recovery runs later, the effective stop time is the break start plus two hours. The session keeps the focus earned before the break and counts exactly 7,200 seconds for that break.

Migration 0021 binds later events to the user and team on the first `start` at sequence 0. A user who predicts an unused `session_id` could claim it first and block the intended owner's start. We consider pre-claiming low risk because live status does not publish active session UUIDs and the start time would have to be predicted before the first insert. Web IDs derive from the user ID and start time in milliseconds. The team activity feed can expose completed session IDs.

The web timer inserts the stop event and then upserts the `study_sessions` summary in a separate request. If the second request fails, the event history can show a stopped session without a saved summary.

## Task 3 — Join by code only

Migration 0020 accepts a join code only. Team IDs are for display and lookup. Admin approval is still required for requests, and email invites are unchanged. This supersedes the team-ID join option in PRD.md R-TEAM-03. Only one request can be pending per user across all teams.

Attempt limiting is NOT implemented. Each join code has eight hexadecimal characters (32 bits). The pending-request limit does not restrict failed guesses. A follow-up task should limit failed attempts and test repeated guesses without revealing which teams exist.

## Task 2 update after the handoff

Migration 0019 locks calendar creator_id for everyone, including admins and service_role. Active admins can still edit and delete shared events. Departed users cannot delete their own personal events from their former team. The regression script is scripts/test-rls-calendar-owner.mjs.

## Task 1 update after the handoff

Notification creation is backend-only after 0018; no creator exists yet. Follow-up: SECURITY DEFINER triggers for task assignment, join requests, announcements.

The audit below describes the 0017 baseline. Migration 0018 limits authenticated clients to reading their own active-team or teamless notifications and updating only read_at. It removes client creation and deletion. The regression script is scripts/test-rls-notifications.mjs.

## Historical audit through 0017

**Isolation is incomplete.** Team B could write a self-addressed notification tagged to team A. An admin could replace another creator on a shared calendar event. See [the regression checks](OLD_BUG_CHECK.md). No fixes, commits, branch switches or live operations.

## Inherited state

`git log -5 --oneline` returned only these commits.

```
e91f26c chore: confirm new password field and mail template polish
896c802 Roost rebuild M0-M8
```

`git branch -a` listed main, active v1-rebuild and remotes/origin/v1-rebuild. No fetch. Initial `git --no-optional-locks status --short --branch` follows. The 24 unstaged files accounted for 367 insertions and 109 deletions. There were also 33 untracked files including the Gravitas directory. This audit changed AGENTS.md and added two reports outside ignored outputs.

```
## v1-rebuild...origin/v1-rebuild
 M android/app/src/main/java/com/roost/academic/widget/RoostWidgetPlugin.kt
 M android/app/src/main/java/com/roost/academic/widget/RoostWidgetStore.kt
 M docs/PHASE_LOG.md
 M docs/SECURITY_AUDIT.md
 M package.json
 M scripts/rls-harness.mjs
 M scripts/test-rls-m1.mjs
 M scripts/test-rls-m8.mjs
 M src/hooks/use-auth.ts
 M src/hooks/use-calendar.ts
 M src/hooks/use-tasks.ts
 M src/hooks/use-team-profiles.ts
 M src/hooks/use-team.ts
 M src/hooks/use-timer.ts
 M src/hooks/use-vault.ts
 M src/lib/widget-bridge.ts
 M src/routes/analytics.tsx
 M src/routes/chat.tsx
 M src/routes/index.tsx
 M src/routes/settings.tsx
 M src/routes/tasks.tsx
 M src/routes/team.tsx
 M src/routes/timer.tsx
 M supabase/.temp/cli-latest
?? .agents/
?? scripts/test-rls-security-0017.mjs
?? src/lib/__tests__/batch2-safety.test.ts
?? src/lib/safe-url.ts
?? supabase/migrations/0017_security_hardening.sql
```

## What ran

Node v25.6.1, npm 11.9.0. Existing node_modules reused. TEMP, TMP and npm_config_cache pointed at NEW/.tanstack. No clean reinstall or lifecycle scripts. Raw logs are in the ignored .tanstack directory.

```text
$ npm.cmd install --offline --no-audit --no-fund --ignore-scripts --no-save

up to date in 3s
exit 0
$ npm.cmd run typecheck

> roost@1.0.0 typecheck
> tsc --noEmit

exit 0
$ npm.cmd run lint

> roost@1.0.0 lint
> eslint .

exit 0
$ npm.cmd run build

> roost@1.0.0 build
> vite build

vite v7.3.8 building client environment for production...
transforming...
✓ 2587 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                               1.04 kB │ gzip:   0.53 kB
dist/assets/index-VIC8s4j6.css               39.53 kB │ gzip:   7.49 kB
dist/assets/date-key-Ccp_KIIi.js              0.14 kB │ gzip:   0.14 kB
dist/assets/skeleton-DXUoFZQF.js              0.17 kB │ gzip:   0.16 kB
dist/assets/safe-url-NrFHlUNy.js              0.26 kB │ gzip:   0.20 kB
dist/assets/textarea-BM8yHANj.js              0.39 kB │ gzip:   0.28 kB
dist/assets/input-BD9vwuQQ.js                 0.40 kB │ gzip:   0.28 kB
dist/assets/index-BzDXOhm9.js                 0.44 kB │ gzip:   0.32 kB
dist/assets/use-team-analytics-DhU29l8y.js    0.56 kB │ gzip:   0.32 kB
dist/assets/label-QsBFhG00.js                 0.57 kB │ gzip:   0.39 kB
dist/assets/index-Bub4Df4G.js                 0.57 kB │ gzip:   0.35 kB
dist/assets/badge-C1hOa4zx.js                 0.57 kB │ gzip:   0.33 kB
dist/assets/index-DY99FTeb.js                 0.60 kB │ gzip:   0.43 kB
dist/assets/member-badge-BYl5gkJk.js          0.73 kB │ gzip:   0.42 kB
dist/assets/index-CYmU-_s2.js                 0.74 kB │ gzip:   0.46 kB
dist/assets/use-profile-DPhi3tw-.js           0.88 kB │ gzip:   0.53 kB
dist/assets/wellbeing-G9HhWFSg.js             0.89 kB │ gzip:   0.54 kB
dist/assets/web-DNiLt1Aw.js                   0.93 kB │ gzip:   0.41 kB
dist/assets/history-CRY7Z1iT.js               1.46 kB │ gzip:   0.70 kB
dist/assets/use-activities-DiCuMlrN.js        1.50 kB │ gzip:   0.69 kB
dist/assets/pagination-DPmBcvEo.js            1.70 kB │ gzip:   0.71 kB
dist/assets/use-notifications-DDSPVBAa.js     1.74 kB │ gzip:   0.79 kB
dist/assets/index-duw5-V7H.js                 1.77 kB │ gzip:   0.77 kB
dist/assets/progress-BHp7BvMK.js              2.21 kB │ gzip:   1.07 kB
dist/assets/useMutation-B_53YeHi.js           2.28 kB │ gzip:   0.94 kB
dist/assets/index-BfeKmkT4.js                 2.75 kB │ gzip:   1.25 kB
dist/assets/routes-D0m1xJ3I.js                2.86 kB │ gzip:   1.18 kB
dist/assets/index-BCkR8NkP.js                 3.32 kB │ gzip:   1.41 kB
dist/assets/hive-nQrCEvNx.js                  3.43 kB │ gzip:   1.59 kB
dist/assets/onboarding-BjQwhlDE.js            3.95 kB │ gzip:   1.35 kB
dist/assets/use-sessions-BRrFDvLi.js          4.36 kB │ gzip:   1.78 kB
dist/assets/web-jGY06MIi.js                   4.54 kB │ gzip:   1.36 kB
dist/assets/use-live-status-CjSKlAD0.js       4.56 kB │ gzip:   2.01 kB
dist/assets/analytics-Gv_AM9Tm.js             4.60 kB │ gzip:   1.42 kB
dist/assets/profile-DPJwPAB7.js               4.68 kB │ gzip:   1.78 kB
dist/assets/checkbox-7NoCKEUz.js              4.70 kB │ gzip:   2.01 kB
dist/assets/settings-DFAxuwTg.js              4.87 kB │ gzip:   2.06 kB
dist/assets/use-team-CAbyt5k3.js              5.48 kB │ gzip:   1.64 kB
dist/assets/notifications-DmIU_Hio.js         6.58 kB │ gzip:   2.65 kB
dist/assets/team-ctV9QOh_.js                  7.04 kB │ gzip:   2.36 kB
dist/assets/auth-RdKHm_ek.js                  7.17 kB │ gzip:   2.06 kB
dist/assets/sessions--9LSx9sS.js              9.21 kB │ gzip:   3.03 kB
dist/assets/chat-BC6iJcUs.js                 10.96 kB │ gzip:   3.28 kB
dist/assets/timer-CMdJY34e.js                16.14 kB │ gzip:   5.17 kB
dist/assets/tabs-TjrTDZ3z.js                 16.16 kB │ gzip:   5.85 kB
dist/assets/tasks-DGh0qr7A.js                17.87 kB │ gzip:   5.07 kB
dist/assets/calendar-CRRYbi0c.js             18.66 kB │ gzip:   6.59 kB
dist/assets/responsive-sheet-DR4LNFsf.js     60.94 kB │ gzip:  19.43 kB
dist/assets/use-auth-Bpgq5NMd.js            242.32 kB │ gzip:  65.11 kB
dist/assets/index-CujcYM6H.js               435.57 kB │ gzip: 139.55 kB
✓ built in 23.71s
exit 0
$ npm.cmd run test

> roost@1.0.0 test
> vitest run


 RUN  v4.1.12 C:/Roost Project/Updated_Project


 Test Files  19 passed (19)
      Tests  69 passed (69)
   Start at  21:27:33
   Duration  5.46s (transform 7.91s, setup 0ms, import 12.76s, tests 1.71s, environment 39ms)

exit 0
```

These results cover compilation, static checks, production bundling and unit tests including timer logic, sessions, goals, wellbeing, deterministic Hive, offline queue, calendar, task logic, live status, mail and safety helpers. They do not establish browser behavior.

## Local PostgreSQL

`docker version --format '{{.Server.Version}}'` reported `open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified.` No supabase, psql or pg_ctl on PATH. Docker startup would write outside NEW. Used npm install --prefix .tanstack/pg-audit --no-audit --no-fund --ignore-scripts --fetch-retries=0 @electric-sql/pglite (added 1 package in 5s, version 0.6.3). No app dependency changed.

`node .tanstack/pg-audit/check.mjs` started disposable PostgreSQL, checked the approved files byte-for-byte as text against .tanstack/review-0001-0017.sql, and ran them in order. The runner provides mock auth.users, JWT helpers, roles, grants, Storage tables and a realtime publication. It adapts the DB connection, row counts, import and template paths in ignored copies. The first M7 copy missed the template path. Correcting the copy's root resolved it. Full output below. The misleading M8 success message includes an optional API test that was **skipped** with no API credentials. The 0017 concurrency block requires independent connections and was excluded. The stock npm run test:rls command was not run. db-common loads .env, db:types targets a project ID and the harness allows a remote override. Avoid them without local safeguards.

## Tables in the disposable database

All 25 public tables had RLS enabled. Policy counts come from pg_policy. Review describes SQL scope, including 0009, 0015 and 0017 overrides. No claim of exhaustive behavioral coverage. Seven tables lack literal team_id, including three relationship tables. Supabase fixture tables are excluded.

| Table | team_id | RLS | Policies | Scope reviewed |
|---|---|---|---:|---|
| activities | Yes | Yes | 3 | Team read and update, self insert |
| announcements | Yes | Yes | 4 | Team read, author or admin edits |
| calendar_events | Yes | Yes | 4 | Personal owner or shared team, creator or admin edits |
| chat_messages | Yes | Yes | 4 | Team read, author or admin update, author delete |
| chat_reactions | No | Yes | 1 | Through message, team-wide delete scope |
| email_logs | Yes | Yes | 1 | Nullable, recipient or admin read |
| goals | Yes | Yes | 1 | Owner, membership on new values |
| invites | Yes | Yes | 3 | Admin or matching email, decline checks status |
| join_requests | Yes | Yes | 2 | Requester or admin, review via RPC |
| live_status | Yes | Yes | 4 | Team read, own writes |
| mail_quota | No | Yes | 0 | Service only, no client policies |
| notification_preferences | No | Yes | 1 | User only |
| notifications | Yes | Yes | 1 | Nullable, self only, team unchecked |
| profiles | No | Yes | 3 | Self or teammate read, self edit |
| project_members | No | Yes | 2 | Through project, any team member manages |
| projects | Yes | Yes | 4 | Team read, owner or admin edits |
| session_events | Yes | Yes | 2 | Owner read and append with membership on insert |
| study_sessions | Yes | Yes | 4 | Owner read and delete, membership on insert and update |
| task_assignees | No | Yes | 4 | Through shared task, creator, admin or assignee manages |
| task_comments | Yes | Yes | 4 | Visible parent and matching team, author edits |
| tasks | Yes | Yes | 4 | Personal owner or team, assignee edit, creator guard |
| team_goals | Yes | Yes | 3 | Team read, admin writes |
| team_members | Yes | Yes | 1 | Team read, changes via RPC |
| teams | No | Yes | 2 | Root id, member read, admin update |
| vault_items | Yes | Yes | 4 | Team read, uploader or admin edits |

## Built but unresolved or untested

- Auth, team creation, requests, invites, roles, removal, code reset and last-admin logic exist. Unique team_members.user_id enforces one membership. The join RPC and onboarding accept slug **or** code, broader than code-only. Real auth, mail delivery and concurrent admin changes remain unverified.
- The root beforeLoad calls an always-allow stub in src/lib/route-guard.ts. Timer, tasks and chat have page checks, while Hive lacks a team gate. Personal tasks, calendar events and goals have owner reads without active membership. Confirm post-leave expectations beyond retained sessions.
- Team task notes are on shared task rows. Session notes are owner-only. Confirm whether the private-notes rule includes task text. Project membership changes and activity edits are open to team members. Project and activity references generally use single IDs without a composite team constraint.
- Timer and session_events already exist in 0003, but only start, break, resume and stop are legal. Pause is missing. 0015 adds live status and restricts event reads to owners.
- Routes and hooks already span analytics, tasks, calendar, chat, announcements, vault and notifications. Offline queue, Android widget, Capacitor and Tauri notification code arrived ahead of isolation sign-off. No device, offline replay, realtime, browser, full Storage service or desktop run. No dedicated data import or leaderboard found. CSV export exists. Mentor stays parked.
- DATABASE_DESIGN describes restore_team but no migration defines it. Its team_id guidance misses indirect relationships. Prior AGENTS references to docs/DECISIONS.md, docs/BUG_LEDGER.md and docs/PRD.md do not resolve. PRD.md is at root. No local ponytail skills found in NEW. Existing .agents/skills/gravitas files were preserved.

## Read coverage

Git inventory plus generated src/routeTree.gen.ts yielded 344 files before this report. All loaded without read errors. Automated text and symbol scan across 250 files included package metadata, source, tests, migrations, docs, Gravitas and native projects. Focused manual review covered security paths, scripts, rules and selected implementation and docs. This was not a line-by-line human review of every file. The 94 binaries were byte-read only (images, icons and Gradle wrapper). See .tanstack/inventory.json for paths. Excluded private .env, Git internals, dependency trees, caches, build products and generated previews. OLD untouched.

## Proposed next tasks, each on its own branch

1. **Close notification isolation.** Add a regression in scripts/test-rls-notifications.mjs, register it in package.json and propose a new supabase/migrations/*_notifications_rls.sql for approval. Test own allowed rows, foreign team inserts and updates, another recipient, null team and departure.
2. **Resolve calendar creator permissions.** If attribution must stay fixed, add scripts/test-rls-calendar-owner.mjs and an approved follow-up migration. Test creator, member, admin and outsider changes separately, including legitimate admin edits and deletes.
3. **Enforce team-required navigation.** Scope src/lib/route-guard.ts, src/routes/__root.tsx and route guard tests. Verify logged out, loading, teamless, invited, active, removed and departed states via direct URLs and browser navigation. Preserve onboarding and recovery. Rerun two-team isolation and frontend checks.

## Database transcript

```text
17 migrations applied
activities true true 3
announcements true true 4
calendar_events true true 4
chat_messages true true 4
chat_reactions false true 1
email_logs true true 1
goals true true 1
invites true true 3
join_requests true true 2
live_status true true 4
mail_quota false true 0
notification_preferences false true 1
notifications true true 1
profiles false true 3
project_members false true 2
projects true true 4
session_events true true 2
study_sessions true true 4
task_assignees false true 4
task_comments true true 4
tasks true true 4
team_goals true true 3
team_members true true 1
teams false true 2
vault_items true true 4
[
  { id: 'roost-vault', public: false },
  { id: 'avatars', public: false }
]
member tasks read 1 rows
member tasks takeover 42501 Only the task owner can change creator_id
member tasks takeover 0 rows
member tasks delete 0 rows
member calendar_events read 1 rows
member calendar_events takeover 0 rows
member calendar_events delete 0 rows
member notes 0 rows
member activity 1 rows
member link 42703 column "activity_id" of relation "tasks" does not exist
member link 0 rows
member announcement path 42501 new row violates row-level security policy for table "objects"
member announcement path 0 rows
outsider tasks read 0 rows
outsider tasks takeover 0 rows
outsider tasks delete 0 rows
outsider calendar_events read 0 rows
outsider calendar_events takeover 0 rows
outsider calendar_events delete 0 rows
outsider notes 0 rows
outsider activity 0 rows
outsider link 42703 column "activity_id" of relation "tasks" does not exist
outsider link 0 rows
outsider announcement path 42501 new row violates row-level security policy for table "objects"
outsider announcement path 0 rows
admin sees Bob notes 0 rows
own notes 1 rows
own vault insert 1 rows
admin changes creator 1 rows
foreign notification 1 rows
[
  {
    to_regclass: null,
    pg_get_constraintdef: 'FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE'
  },
  {
    to_regclass: null,
    pg_get_constraintdef: 'FOREIGN KEY (uploader_id) REFERENCES profiles(id) ON DELETE CASCADE'
  }
]
own shared task 1 rows
admin takes Bob event 1 rows
departed own notes 1 rows
departed team tasks 0 rows
All M1 RLS & team isolation checks passed (rolled back cleanly).
finished test-rls-m1.mjs
All M2 RLS & isolation checks passed (rolled back cleanly).
finished test-rls-m2.mjs
M4 analytics 50x90d benchmark passed in 36ms (streak=90).
finished test-rls-m4.mjs
All M5 RLS, depth & privacy checks passed (rolled back cleanly).
finished test-rls-m5.mjs
All M6 RLS & 20-query SQL search checks passed (rolled back cleanly).
finished test-rls-m6.mjs
All M7 email_logs, mail_quota & send-email integration checks passed (rolled back cleanly, 0 real sends).
finished test-rls-m7-mail.mjs
All M8 avatars bucket, RLS & Storage API checks passed (cleaned up).
finished test-rls-m8.mjs
[PASS] 1a announcements team_id move denied
[PASS] 1b calendar_events team_id move denied
[PASS] 1c study_sessions team_id move denied
[PASS] 1d vault_items team_id move denied
[PASS] 1e projects team_id move denied
[PASS] 1f tasks team_id move denied
[PASS] 1g task scope team->personal denied for assignee
[PASS] 1h task scope team->personal denied for creator/admin
[PASS] 1i task creator_id change denied for non-owner assignee
[PASS] 1j task creator_id change denied for non-owner admin
[PASS] 1k former member cannot update study_sessions after leaving
[PASS] 2a user cannot edit profiles.email directly
[PASS] 2b accept_invite ignores spoofed/stale profiles.email and checks JWT email
[PASS] 2c accept_invite matches JWT email case-insensitively
[PASS] 2d auth.users email update syncs to public.profiles.email
[PASS] 3a soft_delete_team removes team_members so last admin can create/join new team
[PASS] 19a non-author member cannot edit or delete another member's comment
[PASS] 19b admin can delete team comment but cannot edit another member's comment
[PASS] 19a2 non-author member cannot delete another member's comment
[PASS] 1a2 announcements blind update team_id move denied
[PASS] 19c author can edit and delete own comment
[PASS] 19d unrelated team member cannot self-assign onto another's team task
[PASS] 19e existing assignee can manage assignees on team task
[PASS] 20a accept_invite rejects invite for soft-deleted team
[PASS] 22a roost-vault non-UUID folder denies instead of throwing 22P02
finished test-rls-security-0017.mjs

```
