# Roost v1: Product Requirements

**Version:** 1.0 (7 Dec 2026)
**Owner:** Balu
**Builder:** Antigravity with the Gemini 4 Hydrogen model, plus the skills listed in section 9
**Planner and reviewer:** Claude
**Companion files:** `docs/DECISIONS.md` (locked decisions, wins over this file if they conflict), `BUG_LEDGER.md` (bugs this build must not repeat), `REUSE_AUDIT.md` (what to port from the old app), `docs/DATABASE_DESIGN.md`, `AGENTS.md` (rules file for Antigravity)

---

## 1. How this PRD is used

This PRD is written to be executed in small pieces by a fast model, not read once and built in one go.

- Section 5 lists what the app must do. Every requirement has an ID (`R-TEAM-03`) and acceptance criteria.
- Section 9 says how Antigravity builds it: task cards, model settings, skills, evidence rules.
- Section 10 breaks the work into milestones and tasks. Milestone 0 is written out in full. Later milestones are outlines, and each gets full task cards just before it starts, using what the earlier work taught us.
- A task is done only when its acceptance criteria are met with real evidence and the related ledger rows are closed.

---

## 2. Product summary

Roost is a study app for groups of students. Each member runs a focus timer, logs study sessions, sets goals, and sees personal wellbeing stats. The team sees combined analytics, who is studying now, shared tasks, a shared calendar, chat, announcements, and a shared vault. Anyone can create a team. Teams are fully isolated from each other.

**Platforms:** Android (Capacitor), Windows desktop (Tauri), and the web build used for development.

**Rebuild reason:** the old app has one team, a backend nobody on the team controls, and many bugs (see `BUG_LEDGER.md`). This build is multi-team, runs on a database and backend Balu owns, and starts clean.

## 3. Goals, non-goals, success

**Goals for v1**
1. Multi-team: create, join, administer, leave, delete.
2. Timer and sessions that never lose or duplicate data.
3. A timer widget on Android that works.
4. Personal wellbeing and combined team analytics.
5. Tasks, calendar, chat, announcements, vault, search, notifications.
6. A pilot with outside teams to check people actually use it.

**Non-goals for v1**: mentor model and hosting, leaderboard, solo mode, hide-my-subject, importing old data, offline sync (comes after the core works online).

**Success (pilot)**: see section 12.

## 4. Users and roles

| Role | Description |
|---|---|
| Visitor | Not signed in. |
| New user | Signed in with no teams. Can create a team, request membership, accept an invite or view read-only history of their own sessions and goals. |
| Member | Belongs to one through five teams. Selects the active team on each device. Permissions depend on the selected team. |
| Admin | A member with team control. A team can have several. |

The visibility and permission rules are in `docs/DECISIONS.md` decisions 2–8 and 12. Do not restate them in code comments. Read them.

---

## 5. Requirements

Notation: `[B-123]` is a ledger row this requirement closes. `[D-07]` is a decision.

### 5.1 Auth and profile (R-AUTH)

- **R-AUTH-01** Email and password sign up, sign in, sign out, and password reset by emailed link.
- **R-AUTH-02** Session persists across app restarts on Android and desktop. "Remember me" is decided at sign in by choosing the storage type, not with unload handlers. [B-041]
- **R-AUTH-03** No demo login or hardcoded user anywhere in the code. [B-040, D-33]
- **R-AUTH-04** Profile: full name, department, semester, about, avatar, timezone (auto-detected, editable), daily study goal hours. Saved values show after reload, including when the profile loads late. [B-051, B-052]
- **R-AUTH-05** Every day boundary (streaks, heatmaps, today totals) uses the user's saved timezone. One shared helper. [B-021, B-022]
- **R-AUTH-06** Theme loads before first paint with no flash. [B-042]

**Acceptance:** sign up with a new email, close the app, reopen: still signed in. Reload on a throttled connection: no theme flash. Grep finds no demo auth.

### 5.2 Teams (R-TEAM)

- **R-TEAM-01** Create a team: name and a unique team ID (lowercase letters, digits, dashes, 3 to 30 characters). The creator becomes admin. A join code is generated. [D-02]
- **R-TEAM-02** A user can belong to up to five teams. A database insert trigger locks per user and enforces the limit for all admission paths.
- **R-TEAM-03** Request membership by join code only. Allow one pending request per team and five pending requests per user. Users can see and cancel their pending requests. Rate-limit attempts separately. Team creation and invite acceptance preserve unrelated requests.
- **R-TEAM-04** There is no way to search or list teams. [D-05]
- **R-TEAM-05** Admin approves or denies requests. The requester and the admin both get a notification. [D-10]
- **R-TEAM-06** Admin invites by email. The invited person, once signed in with that email, sees the invite and accepts or declines. Invites expire after 14 days. [D-11]
- **R-TEAM-07** Admin can reset the join code. The old code stops working immediately. [D-12]
- **R-TEAM-08** Admin can promote a member to admin and demote another admin. The last admin cannot be demoted or leave. [D-06, D-09]
- **R-TEAM-09** Confirm departure from the specified team. Stop and save its running session. Preserve other memberships and any timer belonging to another team. Notify admins. The last admin must hand over or delete that team.
- **R-TEAM-10** Admin can remove a member. [D-14]
- **R-TEAM-11** Leaving or removal ends shared access only for that team. Owners retain read-only history of their sessions and goals and can still delete personal tasks. Preserve original team attribution and team totals.
- **R-TEAM-12** Delete team: admin only, confirm by typing the team name. Data is hidden immediately, recoverable by an admin for 30 days, then removed.
- **R-TEAM-13** Team settings: admin edits team name. The team ID cannot change.

**Isolation acceptance (every table, automated):**
1. Membership in A grants no access to B shared content. Members of both teams can use each independently and cannot move attributed rows between them.
2. A user with zero teams retains a read-only history page of their own sessions and goals. Shared team data remains inaccessible.
3. A member cannot perform an admin action (approve, remove, reset code, promote, delete team).
4. Private rows (session notes, personal tasks, private events, personal goals) are not visible to teammates or to admins.
5. Storage objects follow the same rules.
6. Tests run as real signed-in users with two or more users per team, and fail the build if any check fails.

### 5.3 Timer (R-TIMER)

Open item O-1 (pause versus break) is decided before this milestone starts. Default used below: one "break" action; the old separate "pause" is dropped.

- **R-TIMER-01** Start needs a subject (an activity). Starting creates a session with a client-generated deterministic ID and appends a `start` event. [D-26, D-27]
- **R-TIMER-02** The database enforces one running session per user across all teams and devices. Its starting team is immutable. The timer is one server-backed state machine with the states idle, running, break. Every transition (start, break, resume, stop) is one mutation that appends one row to `session_events`. Invalid transitions (for example resume while running) are rejected. [B-001, D-26]
- **R-TIMER-03** Focus time and break time are computed from events and timestamps. Nothing is read from localStorage as the source of truth. [B-003, B-020]
- **R-TIMER-04** Stop saves exactly one `study_sessions` row. Double tapping Stop, a retry, or two devices stopping the same session results in one row. [B-002, B-009, B-010, D-27]
- **R-TIMER-05** The client never deletes "duplicate" rows. The unique key prevents them. [B-004]
- **R-TIMER-06** A running session survives killing and reopening the app, a page reload, and 10 or more minutes in the background, with correct elapsed time.
- **R-TIMER-07** Apply the six-hour stale-session rule lazily on server access. Save the capped session exactly once and notify the owner.
- **R-TIMER-08** Checkpoint reminders: user picks 15, 30, 45, 60 minutes or a custom value. Each fires once per session, on Android and desktop. Changing the setting mid-session works. [B-005]
- **R-TIMER-09** Manual session entry validates: end after start, not in the future, focus not over 6 hours. Invalid input shows a clear error.
- **R-TIMER-10** Live presence: teammates see who is studying, the subject, and elapsed time within 5 seconds. Each member's time is computed from that member's own session. [B-006, D-38] See O-2 for the widget limitation.
- **R-TIMER-11** After Stop, a summary shows subject, focus time, break time, and break count.

### 5.4 Sessions and activities (R-SESS)

- **R-SESS-01** Session list by day and week, newest first, for the signed-in user.
- **R-SESS-02** Edit a session (subject, start, end, notes). Works on Android and desktop. Shows an error if it fails. Writes `edited_at`. [B-120, W-001]
- **R-SESS-03** Delete a session. The app confirms a row was actually deleted before showing success. After delete, the session disappears everywhere, including any cache. [B-121, B-122, B-123, W-002, D-25]
- **R-SESS-04** Only the owner with active membership in the original team can edit or delete a session. Former members retain read-only access.
- **R-SESS-05** Activities (subjects): create, pick from recent, rename. Names are normalized so "dbms", "DBMS", and "DBMS " are one activity. Reuse the normalization logic from the old app.
- **R-SESS-06** Session notes are visible only to the owner. [B-066]

### 5.5 Goals (R-GOAL)

- **R-GOAL-01** Personal goals: weekly hours, monthly hours, or hours for one activity, with a start and end. Create, edit, archive, restore. Mutations require active membership in the original team. Former members retain read-only access.
- **R-GOAL-02** Goal progress is computed from sessions in the user's timezone. Saved goals persist across restart. [B-035]
- **R-GOAL-03** Optional team goal (weekly hours), set by an admin and visible to all members. [D-18]
- **R-GOAL-04** No hardcoded targets. The dashboard weekly goal comes from the user's own goal, falling back to daily goal times 7. [B-031]

### 5.6 Wellbeing (R-WELL)

- **R-WELL-01** Today, this week, this month, and last 7 days: focus time, break time, number of sessions, focus ratio.
- **R-WELL-02** Daily trend chart and a monthly heatmap using the user's timezone. A day near midnight and the first and last day of a month land in the right cell. [B-022, B-036]
- **R-WELL-03** Numbers match the session list. Verified by hand for one day and by an automated test.
- **R-WELL-04** Visible only to the owner. [DECISIONS section 4]

### 5.7 Team analytics (R-TEAMAN)

- **R-TEAMAN-01** Combined totals for today, week, month. Six week trend. Top subjects. Member contribution list. 13 week heatmap.
- **R-TEAMAN-02** Team streak: a day counts if at least one member studied. [D-16, B-024]
- **R-TEAMAN-03** All aggregation runs in SQL views or functions scoped to the team. The client never downloads every session. [B-023, D-29]
- **R-TEAMAN-04** With seeded data of 50 members and 90 days of sessions, the analytics page loads in under 2 seconds on a mid-range phone on mobile data. Realtime refresh is debounced.
- **R-TEAMAN-05** The activity feed on the team page is derived from sessions, tasks, and membership events. [D-20, B-060]

### 5.8 Hive Intelligence (R-HIVE)

- **R-HIVE-01** Keyword and rule based assistant. No LLM, no external call. [D-29]
- **R-HIVE-02** Port the 14 existing intents. Fix "today" being treated as "this week". [B-027] Calendar intent filters by user. [B-029]
- **R-HIVE-03** New team intents: team total today and this week, who studied most this week, team streak.
- **R-HIVE-04** Personal intents read only the user's own data. Team intents use one explicit authorized team_id per deterministic SQL call.
- **R-HIVE-05** Named "Hive Intelligence" everywhere, never "AI Assistant". [B-032]
- **R-HIVE-06** Unknown questions get a polite fallback with suggestions.

### 5.9 Dashboard (R-DASH)

- **R-DASH-01** Cards: today, goal progress, who is studying now, tasks due soon, upcoming events. Each card handles loading and error separately.
- **R-DASH-02** Quick add (button on mobile, shortcut on desktop) creates a task, event, or announcement.
- **R-DASH-03** The app fetches data per page, not six providers at login. [B-115]

### 5.10 Tasks and projects (R-TASK)

- **R-TASK-01** Personal tasks (private) and group tasks (team). Fields: title, notes, priority, status, progress, due date, subtasks, comments, attachments, assignees. Personal-task notes are private. Team-task notes are shared with authorized teammates.
- **R-TASK-02** Group tasks: the creator or an admin can edit and delete. Assignees can change status and progress. Everyone in the team can view and comment. [B-064]
- **R-TASK-03** Drag to reorder, and the order is kept after reopening.
- **R-TASK-04** Projects have members through a join table with real user foreign keys. [B-071]
- **R-TASK-05** Create, edit, subtasks, assign, complete, delete all work on Android and desktop. [B-080]

### 5.11 Calendar (R-CAL)

- **R-CAL-01** Private events (owner only) and shared events (team). Shared events: the creator or an admin can edit and delete. [B-065]
- **R-CAL-02** Event types, location, color, reminder, month, week, day, and agenda views.
- **R-CAL-03** Recurrence: daily, weekdays, weekly with custom days, monthly, yearly, with end date or count. Edit or delete one occurrence. Custom days sorted. Long series do not silently truncate. [B-078]
- **R-CAL-04** Creating an event works on Android and desktop. [B-079]
- **R-CAL-05** Reminders produce notifications.

### 5.12 Chat and announcements (R-CHAT)

- **R-CHAT-01** One team channel per team in v1: send, reply, edit and delete own messages, reactions, mentions, attachments, typing indicator, read receipts.
- **R-CHAT-02** Pin: admin or the message author. [D-17]
- **R-CHAT-03** Announcements: any member posts, with title, body, pin, due date, attachments. The author or an admin edits and deletes.
- **R-CHAT-04** All chat and announcement data and files are readable only by the team. [B-070, B-068]
- **R-CHAT-05** Mentions and announcements create notifications.

### 5.13 Vault (R-VAULT)

- **R-VAULT-01** Links, notes, and files with folders, tags, favorites, pins. The creator or an admin can edit and delete.
- **R-VAULT-02** Opening a file works on Android and desktop for PDFs, images, and notes. Errors from the storage service are shown to the user. [B-124 to B-127, W-007]
- **R-VAULT-03** Files are stored under `{team_id}/{user_id}/...` in buckets that the migrations create. [B-072, B-073]
- **R-VAULT-04** Files saved for offline use live on the device filesystem, not localStorage. [B-128, D-32]

### 5.14 Notifications (R-NOTIF)

- **R-NOTIF-01** In-app inbox with unread badge, mark read, mark all read, delete, and tap to open the right screen.
- **R-NOTIF-02** Local notifications for checkpoints, calendar reminders, and task due dates on Android and desktop.
- **R-NOTIF-03** Preference toggles per type. Turning one off stops it. Test each toggle.

### 5.15 Search (R-SEARCH)

- **R-SEARCH-01** One database function per team, ranked in SQL. Covers tasks, events, sessions (own), vault, announcements, projects, chat, and members. [D-30, B-132, B-133] Exclude personal-task notes from searchable text, including searches by the owner.
- **R-SEARCH-02** Multi-word queries match in any order. Tags and status are searched.
- **R-SEARCH-03** Tapping a result opens that exact item. [B-134]
- **R-SEARCH-04** Stale requests are cancelled so old results never overwrite new ones.
- **R-SEARCH-05** A test set of 20 queries with expected top results passes.

### 5.16 Settings and updates (R-SET)

- **R-SET-01** Every button in Settings does something that is tested, including the update button. [B-050]
- **R-SET-02** Update flow: a badge appears when a newer version exists. Settings shows current version, latest version, release notes, and an update button. Android opens the APK download. Desktop uses the Tauri signed updater. [D-40, D-41, D-42]
- **R-SET-03** Notification preferences, theme, password change, sign out, team info with leave team.

### 5.17 Popups and navigation (R-UI)

- **R-UI-01** One popup component: bottom sheet on mobile, dialog on desktop. Used for every create, edit, detail, and confirm popup. [D-31, B-160 to B-164]
- **R-UI-02** At 360 pixels wide, with the keyboard open, no popup overflows horizontally, every field is reachable, and the primary button is visible.
- **R-UI-03** Android back button closes the topmost open overlay first (dialog, sheet, menu, select), then goes back in history, and on the home screen shows one exit toast. The toast appears once, lasts 2 seconds, and a second press within that time exits. Inactive on loading and sign-in screens. [B-129 to B-131, W-005]

### 5.18 Android timer widget (R-WID)

Full spec in section 11. Top priority. [D-34 to D-39, B-140 to B-154, W-003]

### 5.19 Desktop (R-DESK, milestone 8)

- **R-DESK-01** Windows build with checkpoint and reminder notifications, using the five existing notification commands.
- **R-DESK-02** Signed updater against the release source.

### 5.20 Offline (R-OFF, milestone 8)

- **R-OFF-01** Offline queue for sessions, tasks, and events. Every queued item carries user ID and team ID, and is partitioned by them. [B-090, B-091]
- **R-OFF-02** Conflicts are resolved and errors are logged, never swallowed.

---

## 6. Non-functional requirements

| Area | Requirement |
|---|---|
| Security | Row level security on every table, no exceptions. The service role key is never in client code or the repo. Storage policies follow table rules. Secrets only in environment files that are git-ignored. |
| Data integrity | Every write verifies an affected row (D-25). Migrations are applied and verified by script (D-24). Applied migrations are never edited, only followed by new ones. |
| Performance | First screen under 3 seconds on a mid-range Android phone on 4G. Lists paginated. No client side aggregation over all team sessions. |
| Reliability | A session is never lost or duplicated. Failed writes show an error and keep the user's input. |
| Privacy | Private data stays private, including from admins (D-08). No analytics SDKs in v1. |
| Accessibility | Tap targets at least 44 pixels. Text contrast passes in light and dark. Every icon button has a label. |
| Compatibility | Minimum Android version and desktop target set in milestone 0 (O-4, O-5). |
| Maintainability | Route files under about 300 lines. Components do not call Supabase directly. Pure logic has unit tests. |
| Observability | Client errors are logged to one place with user ID and team ID. No third party in v1. |

## 7. Data model (entities only)

`DATABASE_DESIGN.md` defines tables, columns, security rules, and tests. Entities this PRD needs:

teams, team_members, join_requests, invites, profiles, activities, study_sessions, session_events, goals, team_goals, tasks, task_assignees, projects, project_members, calendar_events, chat_messages, chat_reactions, chat_reads, announcements, vault_items, notifications, notification_preferences, app_releases (or a hosted manifest).

Every team-owned table has `team_id`. Every table has row level security.

## 8. Technical stack (locked)

- Vite, React 19, TypeScript strict, TanStack Router, TanStack Query, Tailwind v4, only the shadcn components in use.
- Supabase (Postgres, Auth, Realtime, Storage) on a project Balu owns.
- Capacitor for Android, Tauri for Windows. No TanStack Start, no nitro, no Lovable packages. [D-23, D-33]
- Tests: Vitest for pure logic, SQL isolation tests against a local database, manual live checks on a real device.
- Reuse from the old app only what `REUSE_AUDIT.md` marks safe, and only files named in a task.

---

## 9. Building with Antigravity

### 9.1 Roles

| Who | Does |
|---|---|
| Balu | Owns decisions, runs live tests on a real device and desktop, merges. |
| Claude | Writes task cards, reviews every diff against the card, keeps the ledger. |
| Antigravity with Gemini 4 Hydrogen | Executes one task card at a time. |

### 9.2 Model settings

Hydrogen is Google's fast model for everyday coding and agentic work. It runs quickly and cheaply, so it gets small, tightly defined jobs. Planning and review stay outside the build loop.

| Task type | Thinking setting | Notes |
|---|---|---|
| Mechanical (port a file with no logic change, rename, config) | Low or Medium | Always give the exact file list. |
| Normal feature task | Medium | Default. |
| State machine, SQL migrations, row level security, Kotlin widget code | High or the highest tier | Claude reviews before merge. Never merge on tests alone. |
| Failed twice on the same task | Stop. Send the diff and output to Claude. | Do not let it retry in a loop. Orchestrator (Carbon plus Hydrogen) is an option if your plan has it. |

Run one build task at a time, on its own branch. Parallel agents are fine for read only audits, never for writing code to the same files.

### 9.3 Skills and when to use them

| Skill | When |
|---|---|
| `/art-prompt-refiner` | On each task card before it goes to Antigravity. The card template already follows Act as, Request, Terms. |
| `/ponytail:ponytail` (full) | On every build task, to stop over-building. The old app drowned in unused abstractions. |
| `/ponytail:ponytail-review` | After each task diff, before it reaches Claude. |
| `/ponytail:ponytail-audit` | At the end of each milestone, on the whole repo. |
| `/ponytail:ponytail-debt` | At the end of each milestone. Every shortcut must map to a ledger row or backlog item. |
| `/caveman` | Chat output only. Code, docs, and commit messages use normal writing. |

Skills not confirmed to be installed in your Antigravity (check before relying): accessibility review, design critique, and frontend design skills for UI tasks. Optional: create three small project skills with the skill creator once the process is stable: apply and verify migrations, run isolation tests, run the live checklist.

### 9.4 Task card template

Every task sent to Antigravity uses this card.

```
TASK T-___: <short name>
Milestone: M_   Branch: m_/t-___-<name>
Thinking: Low | Medium | High

ACT AS: <role, one line>

REQUEST
Goal: <one outcome, one sentence>
Read first (in full): <exact files, old and new>
Create or change: <exact files>
Do not touch: <files and areas>

TERMS
Requirements: <R-IDs>
Ledger rows to close: <B-/W- IDs>
Decisions that apply: <D- IDs>
Acceptance criteria:
 1. <observable, testable>
 2. ...
Tests to add: <what>
Evidence to paste back: <raw command output, git diff, file list, assumptions, files not read>
Live check (done by Balu): <steps on device or browser>
Stop and ask if: <situations needing a decision not in DECISIONS.md>
```

### 9.5 The loop

1. Claude writes the card. Balu runs `/art-prompt-refiner` on it.
2. Antigravity executes with `/ponytail:ponytail`. It must investigate before changing anything, and state its assumptions.
3. Antigravity runs `/ponytail:ponytail-review` on its own diff, then pastes: the diff, raw test output, the list of files it read, and the files it did not read.
4. Claude reviews against the card. Anything outside the card is rejected.
5. Balu runs the live check on a real device or browser.
6. Merge. Close ledger rows. Update `DECISIONS.md` change log if a decision moved.

### 9.6 Evidence rules

- "Should work" is not evidence. Passing tests alone is not evidence. Most old bugs passed tests.
- Evidence is raw output pasted as is, real diffs, and results from a real device.
- Predicted outputs, tables written by the agent, and local screenshots from the agent are rejected.
- Security work (migrations, row level security, storage) needs the two-user isolation tests green on the live project, plus Claude's review.

### 9.7 Guardrails for the builder (copied into `AGENTS.md`)

1. Do not invent the schema. Use `DATABASE_DESIGN.md`.
2. Do not add a dependency unless the task lists it.
3. Components never call Supabase directly. Data goes through hooks that take the team.
4. No localStorage as a source of truth.
5. Every write checks that a row was affected.
6. Never edit an applied migration. Add a new one.
7. Do not copy old files unless the task names them. Copying means reading the whole file first, listing its ledger rows, and fixing them.
8. No refactors outside the task. No scope creep. No touching working code.
9. No secrets in the repo.
10. If a task needs a product decision not in `DECISIONS.md`, stop and ask.
11. Report files not read.

### 9.8 Definition of done

**Task:** acceptance criteria met with evidence, ledger rows closed, isolation tests updated if data changed, review done, no TODO without a ledger or backlog row, migrations applied and verified on the live project, live check passed.

**Milestone:** live checklist passed on a real Android device (and desktop when relevant), `/ponytail:ponytail-audit` clean or every finding tracked, `/ponytail:ponytail-debt` reviewed, a git tag created.

### 9.9 Scope control

New ideas go to `docs/BACKLOG.md`. They enter a milestone only through a change log entry in `DECISIONS.md`.

---

## 10. Milestones and tasks

### M0. Foundation (about 1 week)

**Exit criteria:** app builds and runs on web and a real Android device; light and dark themes work; one popup component passes the 360 pixel check; the database verify script works; unit tests run; the Android back button behaves.

| Task | What | Key acceptance |
|---|---|---|
| T-001 | Scaffold: Vite, React 19, TypeScript strict, TanStack Router and Query, Tailwind v4, path alias, lint, format. Scripts: dev, build, typecheck, test. | `npm run build` and `npm run typecheck` pass. Route `/` renders. No TanStack Start, nitro, or Lovable anywhere. |
| T-002 | Port design tokens and theme from `src/styles.css`, `theme.tsx`, `utils.ts`. | Light and dark toggle, choice persists, no flash on throttled reload. [B-042] |
| T-003 | Install only the shadcn primitives needed: button, input, textarea, label, select, checkbox, switch, tabs, badge, avatar, dropdown-menu, popover, progress, skeleton, sonner. | No unused primitive files. No unused dependency. |
| T-004 | `ResponsiveSheet`: bottom sheet on mobile (vaul), dialog on desktop. Uses `dvh`, scrolls inside, keyboard safe, edge margins, single column forms. Demo page with a create-event style form and a confirm dialog. | Passes R-UI-02 at 360 pixels wide with the keyboard open. [B-160 to B-164] |
| T-005 | App shell and routing: layout, sidebar and mobile navigation, top bar, route guard stub, error boundary, 404, per-route page titles. No data providers. | Titles update per route. Layout correct at 360 and 1280 pixels. [B-043, B-115] |
| T-006 | Supabase client and environment handling, type generation script, `.env.example`, git-ignored secrets. | No key in the repo. Types generate from the live schema. |
| T-007 | `db:apply` and `db:verify` scripts. Verify compares repo migrations to the applied list and fails on any mismatch. | Green on the live project. Red when a migration is deliberately left unapplied. [D-24] |
| T-008 | Vitest setup. Port and test `session-lifecycle`, `activity-normalization`, `recurrence`. Pass "now" and timezone as arguments. | Tests green. No localStorage or `Date.now()` hidden inside pure functions. [B-020, B-078] |
| T-009 | Android shell: Capacitor config, debug APK builds, runs T-005 on a device. Back button handler per R-UI-03. | Live check on device: overlay closes first, one 2 second exit toast, inactive on sign-in. [B-129 to B-131] |

### M1. Auth and teams

Task cards written after `DATABASE_DESIGN.md` is approved.

| Task | What |
|---|---|
| T-101 | Migration 0001: profiles, teams, team_members, join_requests, invites, row level security. |
| T-102 | Isolation test harness: two or more users per team, runs against the live project and a local database. |
| T-103 | Sign up, sign in, sign out, reset password, profile screens. |
| T-104 | Onboarding and membership management support team creation, code-only requests, pending requests and direct invitations. |
| T-105 | Admin screens: requests, invites, members, roles, code reset, remove. |
| T-106 | Leave team, last admin rule, delete team with recovery window. |
| T-107 | Read-only history page for users with zero teams showing their own sessions and goals. |
| T-108 | Complete isolation suite for every table and storage rule so far. |

**Exit:** all R-AUTH and R-TEAM criteria met, isolation suite green on the live project, two real accounts tested on a real phone.

### M2. Timer, sessions, activities, goals

| Task | What |
|---|---|
| T-201 | Migration: activities, study_sessions, session_events, goals, with security rules and tests. |
| T-202 | Timer reducer as a pure module with exhaustive tests (every transition, every invalid transition, kill and reopen, double stop). High thinking. |
| T-203 | Timer mutations and presence. |
| T-204 | Timer UI, summary dialog, manual entry. |
| T-205 | Session list, edit, delete with affected row checks. |
| T-206 | Activities and goals. |
| T-207 | Checkpoint and 6 hour cap notifications (web and Android). |

**Exit:** R-TIMER, R-SESS, R-GOAL met. Live: kill the app mid-session, double tap Stop, edit and delete on Android and desktop.

### M3. Android timer widget (top priority)

Task cards after M2. Spec in section 11. High thinking, Claude reviews every diff.

**Exit:** the full device test script passes on a real phone.

### M4. Wellbeing, team analytics, Hive Intelligence, dashboard

SQL views and functions first, then screens. Seeded 50 member data set for the performance check.

### M5. Tasks, projects, calendar

### M6. Chat, announcements, vault, notifications, search

Includes native file opening on Android and desktop and the 20 query search test set.

### M7. Settings, update flow, polish

Release pipeline on GitHub (O-9), update badge, Settings screen, accessibility pass, empty and error states.

### M8. Offline and desktop

Offline queue, desktop build, signed updater.

### M9. Pilot

See section 12. Can start once M6 is stable. Does not wait for M8.

---

## 11. Timer widget spec (Android)

**Principles** [D-34 to D-39]
1. The widget stores the session start time, the break events, and the subject. Elapsed focus time is computed from those. The display never depends on ticks for correctness.
2. Stop with the app closed writes the session into a local queue. Each queued item has its own deterministic ID. The app saves the queue on next open, idempotently, and clears each item only after a confirmed save. [B-154]
3. All widgets refresh on the minute tick and on every session event. [B-153]
4. A boot receiver restores the tick for an active session. [B-143]
5. Idle subject selection and the running session's subject use separate stored values. [B-145]
6. Today's total resets by date inside the widget. [B-144]
7. Update failures are logged, not swallowed. [B-147]
8. Durations under one minute show seconds. [B-148]
9. An unnamed session follows one agreed rule across the app and the widget. [B-149]
10. The widget plugin takes no token, URL, or key. [B-100]
11. Exact alarm permission is checked at runtime, and the display stays correct if it is denied. [B-142]

**Widgets:** focus (start, break, resume, stop, subject chips), current session, today summary, breakdown. All four obey the principles above.

**Device test script** (run on a real phone, every item is recorded as pass or fail with a note):
1. Start from the widget with the app closed. Elapsed time advances at least every minute.
2. Take a break and resume from the widget. Break time is correct.
3. Stop from the widget with the app closed. The widget returns to idle.
4. Start and stop a second session before opening the app.
5. Open the app. Both sessions are saved exactly once. All widgets update.
6. Start a session from the app. All widgets show it.
7. Reboot the phone mid-session. After boot, elapsed time continues correctly.
8. Run past midnight. Today's total resets.
9. Tap a subject chip on an idle widget while a session runs in the app. The running subject does not change.
10. Very long subject name truncates cleanly. Chips readable in light and dark.
11. Deny exact alarms in system settings. Elapsed time stays correct when the widget is refreshed.
12. Force stop the app, then use the widget. It still works.

---

## 12. Pilot

**Who:** 3 to 5 study groups outside Balu's own, at least 3 members each, running for 2 weeks after M6.

**Measure:** invites and requests accepted, members active per week, sessions per member per week, teams still active in week 2, sessions lost or duplicated, isolation incidents, crashes reported.

**Suggested pass bar (Balu can change it before the pilot starts):**
- At least 3 of 5 teams have 3 or more active members in week 2 (active means at least 3 sessions that week).
- Zero data isolation incidents.
- Zero lost or duplicated sessions.
- Every reported crash has a ledger row.

Interviews with 3 to 5 groups happen before and during the build, not after.

---

## 13. Risks

| Risk | Mitigation |
|---|---|
| The fast model drifts on long or vague tasks. | Small task cards, exact file lists, stop conditions, Claude review, live tests. |
| Database drift again. | `db:verify` runs before every live test and before every merge that touches data. |
| Widget complexity. | Own milestone, High thinking, Claude review, device script as the only definition of done. |
| Security mistakes in row level security. | Isolation suite in the build from M1, reviewed by Claude, run on the live project. |
| Scope creep. | Backlog file and change log. |
| Hosted plan limits (project pausing, connection limits, storage). | Check the free plan limits before the pilot and decide on a paid plan if needed. |
| Lost Android signing key. | Back it up in two places on day one. |
| Single developer bandwidth. | One milestone at a time. M8 may move after the pilot. |

## 14. Open items

| # | Question | Default used |
|---|---|---|
| O-1 | Keep both Pause and Break, or only Break? | Only Break. `pause_count` becomes `break_count`. |
| O-2 | Presence conflicts with option B for the widget: with the app closed the widget cannot tell the server a session ended. | Presence also expires after 5 minutes without a heartbeat. A session running only on the widget appears to teammates after the app next syncs. Fully clearing presence at stop needs option A (stored credential). |
| O-3 | Email confirmation on signup: on or off? | On for the pilot. |
| O-4 | Minimum Android version. | Set in T-009. |
| O-5 | Desktop OS targets. | Windows only. |
| O-6 | Can members export their own history before a team is hard deleted? | Add a CSV export in M7. |
| O-7 | After the 30 day window, are members' sessions in a deleted team removed too? | Yes, with the team. |
| O-8 | Where does Antigravity read project rules, and which skills are installed? | `AGENTS.md` at the repo root. Confirm. |
| O-9 | Release source for updates (public releases repo or hosted manifest). | Public releases repo. |
