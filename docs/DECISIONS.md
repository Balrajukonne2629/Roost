# DECISIONS (final)

1. Fresh start. No data import. Ignore any import work.
2. Each user can belong to up to five teams and independently have up to five pending join requests, one per team.
   - Drop `UNIQUE (user_id)` on `team_members`. Keep the existing primary key `(team_id, user_id)`. An insert trigger must lock per user before counting memberships so concurrent approvals, invite acceptance and team creation share the same five-team limit.
   - Change `join_requests_one_pending_per_user` to a unique index on `(user_id, team_id) WHERE status = 'pending'`. Enforce the total pending limit separately. Both `create_team` and `accept_invite` must preserve pending requests for other teams.
3. Join: code -> request -> admin approves. Any member can see and share the join code. Admin can reset it. Direct invite is admin only. Join requests are rate-limited per user.
4. Team features require membership. Users without a team retain onboarding and read-only history under decision 12.
5. Teammates see study time, subjects, live status and shared tasks including team-task notes. Session notes and personal tasks are private to the author. Exclude personal-task notes from search.
6. Admin: approve, remove, reset code, manage shared content, hand over. No private notes. No chat delete (author only). The last admin must hand over before leaving, unless deleting the team.
7. Leaving or removal ends access to that team only. Use `leave_team(p_team_id)`. The legacy `leave_team()` works only with exactly one membership. Leaving stops and saves a running session for the departing team and leaves another team's timer alone. Leavers retain read-only access to their own sessions and goals. Owners can still delete personal tasks. Preserve team totals. Delete-my-data is a future feature.
8. The database enforces one running session per user across teams and devices. The starting team is immutable. Break state lives on the server (`session_events`). Apply the six-hour stale-session rule lazily on access. Active team is per device. Timer and live status are global per user.
9. Hive stays deterministic SQL. One team_id per call. Mentor is parked. Later contexts: team (team_id) and user-in-team (user_id, team_id).
10. Break only. PRD O-1 stands. Use break and resume events. There is no pause event.
    - With migration 0026, every client, including the Android widget through the app, must pass the active session's observed `seq` as `p_expected_seq` to `take_break` and `resume_session`, together with `p_session_id`. Use the sequence seen before the action. Retry with the same pair. On a stale sequence, refresh server state and require a new user action before sending another transition. The widget opens the app and never advances the sequence itself.
11. The Android Study Timer spike supersedes the app-only widget and PRD section 11 credential rule. Kotlin alone signs in and refreshes on Android. Only the access token, expiry and user profile return to the WebView. After native acceptance, remove the previous project session from both web stores. Remember Me allows Keystore-encrypted persistence in no-backup storage. Otherwise credentials live only in process memory. Browser and desktop retain their existing Supabase client. The debug spike accepts only the disposable loopback API and a matching public key. Never use a privileged key.
12. Users with zero teams keep a read-only history page for their own sessions and goals (PRD T-107).
13. Create storage buckets only for actual upload paths in code. Use the existing `activities` table. Drop the proposed `team_activities` work.
14. Approved for leave and admin removal only. Stop and save that team's timer at server time in the same transaction as membership deletion. Preserve other teams' timers. Exclude open breaks from focus and apply lazy expiry at six hours of focus or two hours on an open break. Retries cannot duplicate or extend the session. A valid earlier offline stop synced after departure may shorten it.
    - Existing draft, pending approval. Team soft-delete saves affected timers. Hard-delete drops them without saving.

## Phase 0b documentation reconciliation

These decisions govern v2. The table records changes from earlier requirements and the database through migration 0023.

| Source | Difference |
| --- | --- |
| AGENTS.md and PRD.md R-TEAM-02/03 | Replace the single-team rule with decision 2. Requests use a join code only. Team IDs remain for display and lookup. |
| docs/DATABASE_DESIGN.md sections 3–4 and docs/CURRENT_STATE.md | The current single-user uniqueness constraints describe the old limits. Decision 2 replaces both. Pending capacity and request rate limiting are separate checks. |
| docs/CURRENT_STATE.md and docs/OLD_BUG_CHECK.md | Decisions 5 and 7 resolve note visibility and post-leave access. Missing buckets and the absent team_activities table alone require no schema changes. |

## Backlog

- chore: adopt generated Supabase types (25 narrowed fields)

### App timer integration (manual test pending)

- The timer page uses the authenticated user's global active session. Selecting a team changes the context for the next start and manual entry. The active timer keeps its original team.
- Break, resume and stop use the session ID and the observed event sequence. Migration 0028 adds the sequence-aware stop overload. The original one-argument and offline timestamp overloads remain available. Never automatically replay a stale action against a newer sequence.
- The server saves timer summaries and updates presence. The app refreshes on open, focus and reconnect. At a break or focus deadline it requests server state so the server can apply lazy expiry. Manual session entry and the legacy widget queue remain separate.

### Widget phase

- **Silent loss of a local start (open)** — Android's `startFromWidget` records a running timer locally without a server start. Opening the app can sync an idle state over it before a stop is queued, losing the session without warning. Verify recovery when the app opens during a widget-started session.

### Phase 6

- **R-SEARCH-01 (open)** — In `scripts/test-rls-multi-team.mjs`, “team notes shared and personal notes excluded from search” fails on both 0025 and 0026. Searching for a marker found only in a personal task's notes returns one task for its owner (expected zero). The teammate and admin received zero matches. Keep the assertion enabled. Exclude personal notes from searchable text even for the owner while retaining shared task note search.
