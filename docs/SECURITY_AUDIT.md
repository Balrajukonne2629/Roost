# Security Audit: `Updated_Project` (Auth, Authz, Storage, Edge Functions, Client, Abuse)

**Scope:** Read-only static & dependency audit of `Updated_Project` (`c:\Roost Project\Updated_Project`). No code or configuration was modified.

---

## Executive Summary & Top 10 Fixes (Ordered by Priority)

| # | Finding | Severity | Status | Evidence | Fix | Effort |
|---|---|---|---|---|---|---|
| 1 | `send-email` Edge Function allows arbitrary email relay & has `email_logs` template mismatch (`"invite"` vs `'team_invite'`) bypassing 24h dedupe | **High** | **Closed** *(local code & DB test; deploy unverified)* | Fixed in `policy.ts`, `index.ts`, `use-email.ts`, `team.tsx`; verified by `npm test` (55/55) & `npm run test:rls` (M7) | Validate `{ invite_id }` against `public.invites`, render server-side, write `'team_invite'` fail-closed. | M |
| 2 | `study_sessions_update_owner` lacks `is_team_member(team_id)` in `WITH CHECK`, allowing cross-team analytics/feed injection | **High** | **Closed (local DB)** *(0017 not applied to live)* | Fixed in `0017_security_hardening.sql` (`WITH CHECK ... AND is_team_member(team_id)` + `prevent_team_id_change` trigger); verified in `test-rls-security-0017.mjs` (`1c`, `1k`) | Add `AND is_team_member(team_id)` to `WITH CHECK` and immutable `team_id` trigger. | S |
| 3 | `route-guard.ts` is an M0 no-op stub (`{ allow: true }`); route protection relies solely on per-page UI checks | **Medium** | **Open** | `src/lib/route-guard.ts:1-4`, `src/routes/__root.tsx:21-23` | Implement real `beforeLoad` auth/team checks in `checkRouteAccess()` so unauthenticated users are redirected to `/auth` before route render. | S |
| 4 | `SECURITY DEFINER` functions in `public` remain executable by `anon` (20 of 21 functions, including `0011` & `0013`) | **Medium** | **Open** | Live `pg_proc` `has_function_privilege('anon', p.oid, 'EXECUTE') = true` for 20/21 funcs; only `consume_mail_quota` (`0014`) is `false` | Add `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon;` (must explicitly revoke `anon`, not just `PUBLIC`). | S |
| 5 | `invites_decline_invitee`, `tasks_update_*`, `calendar_update_*` lack restrictive `WITH CHECK` clauses (column/scope tampering) | **Medium** | **Partial (local DB)** *(0017 not applied to live)* | `tasks_update_owner_admin_or_assignee`, `calendar_update_owner_or_admin`, `announcements_update_author_or_admin`, `vault_update_author_or_admin`, `projects_update_owner_or_admin` fixed in `0017_security_hardening.sql` (`WITH CHECK` + immutable `team_id`, task `scope` `team->personal` & non-owner `creator_id` trigger). `invites_decline_invitee` still open. | Add explicit `WITH CHECK` preserving `team_id`, `email`, `invited_by`, `scope`/`visibility`, or enforce immutable columns via `BEFORE UPDATE` trigger. | M |
| 6 | `request_to_join_team` allows unthrottled slug & 32-bit join-code enumeration | **Medium** | **Open** | `0001_auth_and_teams.sql:271-304`, `0002_fix_generate_join_code.sql:7` (no `0015`/`0016` applied) | Increase join code entropy (e.g., 12+ base32/alphanumeric chars), separate slug vs secret join-code lookup, and add per-user attempt rate limiting. | M |
| 7 | `task_comments_team` & `chat_reactions_team` allow any team member to edit/delete any teammate's comments/reactions | **Medium** | **Partial (local DB)** *(0017 not applied to live)* | `task_comments_team` split into 4 policies in `0017_security_hardening.sql` (author edit; author or team-task admin delete); verified in `test-rls-security-0017.mjs` (`19a`–`19c`). `chat_reactions_team` still open. | Split `FOR ALL` into `SELECT`, `INSERT`, `UPDATE`, `DELETE` policies restricting `UPDATE`/`DELETE` to `user_id = (select auth.uid())` (or admin). | S |
| 8 | `get_team_activity_feed` (`p_limit` unbounded) & `search_team_items` (unescaped `ILIKE` wildcards, unbounded `p_query`) | **Medium** | **Open** | `0004_team_analytics_views.sql:97-150`, `0006_chat_vault_notifs_search.sql:127-200` (no `0015`/`0016` applied) | Clamp `p_limit` (`LEAST(GREATEST(p_limit, 1), 100)`), bound `p_query` length, and escape `%`/`_`/`\` before `ILIKE`. | S |
| 9 | `vault_items.url` allows non-HTTP(S) schemes (`javascript:` / `data:`) passed to `window.open()` | **Medium** | **Open** | `src/hooks/use-vault.ts:68-72`, `0006_chat_vault_notifs_search.sql:38` | Enforce `^https?://` check on `url` in both client (`use-vault.ts`) and DB `CHECK` constraint. | S |
| 10 | `send-email` leaks internal error/secret names, uses `Access-Control-Allow-Origin: *`, and trusts `x-forwarded-for` | **Low** | **Closed** *(local code; deploy unverified)* | Fixed in `policy.ts` (`buildCorsHeaders`, `extractClientIp`) & `index.ts`; verified by `mail-policy.test.ts` | Generic client errors, `ALLOWED_ORIGINS` + native origins CORS, `cf-connecting-ip` / `x-real-ip` only. | S |

---

## Batch 1 Security Hardening (`0017_security_hardening.sql` — Local DB Only; NOT Applied to Live)

Tested failing-first then passing against a disposable local Postgres 16 container (`scripts/test-rls-security-0017.mjs`). **Not applied to live Supabase.**

| Deep-Audit # | Item | Status | Verification |
|---|---|---|---|
| #1 | `UPDATE` `WITH CHECK` (+ `is_team_member`) & immutable `team_id` triggers on `announcements`, `calendar_events`, `study_sessions`, `vault_items`, `projects`, `tasks`; task `scope` `team -> personal` & non-owner `creator_id` blocked | **Closed (local DB)** | `1a`–`1k`, `1a2` (28/28 pass) |
| #2 | `profiles.email` direct edit blocked (`prevent_profile_email_edit` trigger), `on_auth_user_email_updated` sync trigger added, `accept_invite` compares against `auth.jwt() ->> 'email'` (case-insensitive) | **Closed (local DB)** | `2a`–`2d` |
| #3 | `soft_delete_team` locks team row and deletes `team_members` rows; one-time cleanup deletes `team_members` for already soft-deleted teams | **Closed (local DB)** | `3a` + cleanup SQL check (`1 -> 0`) |
| #19 | `task_comments_team` split (author edits; author or team-task admin deletes); `task_assignees_team` split (task creator, team admin, or existing assignee manages assignees; all team members select) | **Closed (local DB)** | `19a`, `19a2`, `19b`, `19c`, `19d`, `19e` |
| #20 | `accept_invite` requires `teams.deleted_at IS NULL` | **Closed (local DB)** | `20a` |
| #21 | `set_member_role`, `remove_team_member`, `leave_team` lock team row `FOR UPDATE` (re-check admin/membership under lock) | **Closed (local DB)** | `21a` (2-conn concurrent demote), `21b` (2-conn concurrent leave), `21c` (`pg_proc` check) |
| #22 | `public.safe_uuid()` (canonical UUID regex + `CASE WHEN`) used in `roost-vault` `storage.objects` policies; `delete` also requires `is_team_member` | **Closed (local DB)** | `22a` (returns 0 rows / `42501`, never `22P02`) |

---

## Re-Audit Notes (Post-`send-email` Hardening; Migration `0016` Check)

- **Migration state:** `npm run db:verify` reports **`Verified 14 migration(s) match live database.`** (`0001`–`0014`). Migrations `0015` and `0016` do **not** exist in `supabase/migrations/` or on the live database, so DB-side findings **#2, #4, #5, #6, #7, #8** and client-side findings **#3, #9** remain **Open**.
- **Expanded finding on #4:** Live `pg_proc` inspection (`has_function_privilege('anon', p.oid, 'EXECUTE')`) showed that even `get_pending_join_requests` (`0011`) and `is_task_assignee` (`0013`) still have `anon_exec = true` because `REVOKE ALL ... FROM PUBLIC` does not revoke default privileges granted directly to `anon` in Supabase's `public` schema. Only `consume_mail_quota` (`0014`, which used `REVOKE ALL ... FROM PUBLIC, authenticated, anon`) has `anon_exec = false`.
- **New issues from `send-email` hardening:** No new security vulnerabilities were introduced. Minor edge case: if `provider.send` fails and `markEmailLogFailed` also throws a transient DB error, the `email_logs` row remains `status = 'sent'`, which fails closed by triggering 24h `DEDUPE_24H` for that address.

---

## 1. AUTH MAP

### Auth Paths & Flows
Evidence command:
```powershell
Select-String -Path "c:\Roost Project\Updated_Project\src\**\*" -Pattern "checkRouteAccess|signOut|signIn|signUp|verifyOtp|resetPassword|updateUser|getSession|refreshSession|onAuthStateChange"
```
Observed paths in `src/hooks/use-auth.ts` and `src/routes/auth.tsx`:
- **Sign-in:** `useAuth().signIn(email, password, rememberMe)` (`src/hooks/use-auth.ts:27-32`) calls `setAuthPersistenceMode(rememberMe)` then `supabase.auth.signInWithPassword({ email, password })`. No client-side CAPTCHA on sign-in.
- **Sign-up:** `useAuth().signUp(email, password, fullName, captchaToken)` (`src/hooks/use-auth.ts:34-50`) validates `password.length >= 8` (`src/lib/password-flow.ts:1,9-14`), sets persistence to `"local"`, and calls `supabase.auth.signUp({ email, password, options: { data: { full_name }, captchaToken } })`. `src/routes/auth.tsx:80-83` gates on `captchaToken` only when `VITE_CAPTCHA_SITE_KEY` is set.
- **Signup OTP:** `verifySignupOtp(email, token)` (`src/hooks/use-auth.ts:52-60`) calls `verifyOtp({ email, token, type: "signup" })`. `resendSignupOtp(email, captchaToken)` (`src/hooks/use-auth.ts:62-69`) calls `resend({ type: "signup", email, options: { captchaToken } })` with a 60s client-side cooldown (`RESEND_COOLDOWN_SEC = 60` in `src/lib/password-flow.ts:2`).
- **Password Reset (3-step OTP):**
  1. `resetPassword(email, captchaToken)` (`src/hooks/use-auth.ts:71-74`) calls `resetPasswordForEmail(email, { captchaToken })`; UI catches errors and shows `RESET_SENT_MESSAGE` (`src/routes/auth.tsx:128-131`) to avoid email enumeration.
  2. `verifyRecoveryOtp(email, token)` (`src/hooks/use-auth.ts:76-84`) calls `verifyOtp({ email, token, type: "recovery" })`.
  3. `completePasswordReset(newPassword)` (`src/hooks/use-auth.ts:86-93`) validates min length 8, calls `supabase.auth.updateUser({ password: newPassword })`, then calls `supabase.auth.signOut({ scope: "others" })`.
- **Change Password:** `changePassword(oldPassword, newPassword)` (`src/hooks/use-auth.ts:100-115`) verifies `oldPassword` via `signInWithPassword` then calls `updateUser({ password: newPassword })`. UI (`src/routes/settings.tsx:132-150`) applies a client-only 15s lockout after 5 failures (`MAX_OLD_PW_ATTEMPTS = 5`, `OLD_PW_LOCKOUT_MS = 15_000` in `src/lib/password-flow.ts:3-4`). Does **not** call `signOut({ scope: "others" })`.
- **Sign-out:** `signOut()` (`src/hooks/use-auth.ts:95-98`) calls `supabase.auth.signOut()` (local/global default, called from `src/routes/profile.tsx:56` and `src/routes/settings.tsx:181`).

### Session Storage (Web, Capacitor, Tauri) & Token Refresh
Evidence: `src/lib/supabase.ts:14-53`, `capacitor.config.json:1-8`, `src-tauri/src/main.rs:1-63`, and grep for `capacitor|tauri|Preferences|SecureStorage` in `src/`.
- **Web, Capacitor (Android WebView, `androidScheme: "https"`), and Tauri (Windows WebView2)** all share the single `authStorage` adapter in `src/lib/supabase.ts:14-31`.
- Depending on `localStorage.getItem("roost-auth-storage")`, Supabase tokens (access JWT + refresh token) are stored in `localStorage` (`"local"` / default) or `sessionStorage` (`"session"`). Neither Capacitor Preferences/Android Keystore nor Tauri OS keyring/Stronghold is used.
- **Token Refresh:** Handled automatically by `@supabase/supabase-js` (`persistSession: true, autoRefreshToken: true` at `src/lib/supabase.ts:46-47`) and listened to via `supabase.auth.onAuthStateChange` (`src/hooks/use-auth.ts:20-23`).

### Where the JWT is Used
- Automatically attached as `Authorization: Bearer <jwt>` by `supabase-js` on all PostgREST table/RPC queries, Storage requests (`roost-vault`, `avatars`), and `supabase.functions.invoke("send-email")` (`src/hooks/use-email.ts:20`).
- Verified server-side by Postgres (`auth.uid()`, `auth.jwt() ->> 'email'`) in RLS policies and RPCs, and by `userClient.auth.getUser()` in `supabase/functions/send-email/index.ts:50-62`.

---

## 2. AUTHZ MAP (Tables, RLS Policies, Role Matrix)

All 21 `public.*` tables in `supabase/migrations/0001..0014` have `ENABLE ROW LEVEL SECURITY`.
`anon` has **no** table access (no policies grant `anon` access; all policies check `auth.uid()` or `is_team_member()`/`is_team_admin()`). `service_role` bypasses RLS on all tables.

| Table | `SELECT` | `INSERT` | `UPDATE` | `DELETE` | Role Matrix (`anon` / `auth stranger` / `member` / `admin` / `service_role`) |
|---|---|---|---|---|---|
| `profiles` | Self or teammate (`shares_team_with(id)`) | Self (`auth.uid() = id`) | Self (`auth.uid() = id`) | None | `-` / `R(self),W(self)` / `R(team),W(self)` / `R(team),W(self)` / `All` |
| `teams` | `is_team_member(id)` | None (via `create_team` RPC) | `is_team_admin(id)` | None (via `soft_delete_team` RPC) | `-` / `-` / `R` | `R,U` / `All` |
| `team_members` | `is_team_member(team_id)` | None (via RPCs) | None (via `set_member_role` RPC) | None (via `remove_team_member`/`leave_team`) | `-` / `-` / `R` / `R` / `All` |
| `join_requests` | Own (`user_id = auth.uid()`) or `is_team_admin(team_id)` | None (via `request_to_join_team` RPC) | Own pending -> `'cancelled'` | None | `-` / `R(own),U(cancel)` / `R(own)` / `R(team)` / `All` |
| `invites` | `is_team_admin(team_id)` or matching JWT `email` | `is_team_admin(team_id)` & `invited_by = auth.uid()` | Invitee pending -> `'declined'` *(weak `WITH CHECK`)* | None | `-` / `R/U(own email)` / `R/U(own email)` / `R,I` / `All` |
| `activities` | `is_team_member(team_id)` | `is_team_member` & `user_id = auth.uid()` | `is_team_member(team_id)` *(can overwrite `user_id`)* | None | `-` / `-` / `R,I,U` / `R,I,U` / `All` |
| `study_sessions` | Owner (`auth.uid() = user_id`) | Owner & `is_team_member(team_id)` | Owner (`auth.uid() = user_id`) *(missing `is_team_member(team_id)` in `WITH CHECK`)* | Owner | `-` / `R,U,D(own)` / `R,I,U,D(own)` / `R,I,U,D(own)` / `All` |
| `session_events` | Owner or `is_team_member(team_id)` | Owner & `is_team_member(team_id)` | None | None | `-` / `R(own)` / `R(team),I(own)` / `R(team),I(own)` / `All` |
| `goals` | Owner (`auth.uid() = user_id`) | Owner & `is_team_member(team_id)` | Owner & `is_team_member(team_id)` | Owner | `-` / `R,D(own)` / `R,I,U,D(own)` / `R,I,U,D(own)` / `All` |
| `team_goals` | `is_team_member(team_id)` | `is_team_admin` & `updated_by = auth.uid()` | `is_team_admin` & `updated_by = auth.uid()` | None | `-` / `-` / `R` / `R,I,U` / `All` |
| `projects` | `is_team_member(team_id)` | `is_team_member` & `created_by = auth.uid()` | Creator or `is_team_admin` (`0012`) | Creator or `is_team_admin` | `-` / `-` / `R,I,U/D(own)` / `R,I,U,D` / `All` |
| `project_members` | Team member of project (`FOR ALL`) | Team member of project *(no check that `user_id` is in team)* | Team member of project | Team member of project | `-` / `-` / `R,I,U,D` / `R,I,U,D` / `All` |
| `tasks` | Personal (creator) or Team (`is_team_member`) | `creator_id = auth.uid()` & `is_team_member` | Personal (creator) or Team (creator/admin/`is_task_assignee`) *(no `WITH CHECK`)* | Personal (creator) or Team (creator/admin) | `-` / `-` / `R,I,U(own/assigned),D(own)` / `R,I,U,D` / `All` |
| `task_assignees` | Team task & `is_team_member` (`0012`) | Team task & assignee in `team_members` (`0012`) | Same as `FOR ALL` | Same as `FOR ALL` | `-` / `-` / `R,I,U,D` / `R,I,U,D` / `All` |
| `task_comments` | Team member & (team task or personal creator) (`0012`) | Same + `user_id = auth.uid()` | Same *(no `user_id = auth.uid()` in `USING`!)* | Same *(no `user_id = auth.uid()` in `USING`!)* | `-` / `-` / `R,I,U(any!),D(any!)` / `R,I,U(any!),D(any!)` / `All` |
| `calendar_events` | Personal (creator) or Team (`is_team_member`) | `creator_id = auth.uid()` & `is_team_member` | Personal (creator) or Team (creator/admin) *(no `WITH CHECK`)* | Personal (creator) or Team (creator/admin) | `-` / `-` / `R,I,U/D(own)` / `R,I,U,D` / `All` |
| `chat_messages` | `is_team_member(team_id)` | `is_team_member` & `user_id = auth.uid()` | `is_team_member` & (author or admin) | `user_id = auth.uid()` | `-` / `-` / `R,I,U/D(own)` / `R,I,U,D(own)` / `All` |
| `chat_reactions` | `is_team_member` of message's team | Same + `user_id = auth.uid()` | Same *(no `user_id = auth.uid()` in `USING`!)* | Same *(no `user_id = auth.uid()` in `USING`!)* | `-` / `-` / `R,I,U/D(any!)` / `R,I,U/D(any!)` / `All` |
| `announcements` | `is_team_member(team_id)` | `is_team_member` & `author_id = auth.uid()` | Author or `is_team_admin` | Author or `is_team_admin` | `-` / `-` / `R,I,U/D(own)` / `R,I,U,D` / `All` |
| `vault_items` | `is_team_member(team_id)` | `is_team_member` & `uploader_id = auth.uid()` | Uploader or `is_team_admin` | Uploader or `is_team_admin` | `-` / `-` / `R,I,U/D(own)` / `R,I,U,D` / `All` |
| `notifications` | `user_id = auth.uid()` | `user_id = auth.uid()` | `user_id = auth.uid()` | `user_id = auth.uid()` | `-` / `R,I,U,D(own)` / `R,I,U,D(own)` / `R,I,U,D(own)` / `All` |
| `notification_preferences` | `user_id = auth.uid()` | `user_id = auth.uid()` | `user_id = auth.uid()` | `user_id = auth.uid()` | `-` / `R,I,U,D(own)` / `R,I,U,D(own)` / `R,I,U,D(own)` / `All` |
| `email_logs` | `user_id = auth.uid()` or `is_team_admin(team_id)` | None (service_role) | None | None | `-` / `R(own)` / `R(own)` / `R(team)` / `All` |
| `mail_quota` | None (`0014`) | None | None | None | `-` / `-` / `-` / `-` / `All` |

---

## 3. SECURITY DEFINER Functions

All `SECURITY DEFINER` functions found across `supabase/migrations/*.sql`:

| Function (Migration) | `search_path` | Input Validation | Returns Only Needed? | Execute Grants (`PUBLIC`/`anon`?) |
|---|---|---|---|---|
| `is_team_member(uuid)` (`0001:71`) | `public` | `p_team_id` uuid | Yes (`boolean`) | **Default `PUBLIC` (includes `anon`)** — no `REVOKE` |
| `is_team_admin(uuid)` (`0001:88`) | `public` | `p_team_id` uuid | Yes (`boolean`) | **Default `PUBLIC` (includes `anon`)** — no `REVOKE` |
| `shares_team_with(uuid)` (`0001:106`) | `public` | `p_user_id` uuid | Yes (`boolean`) | **Default `PUBLIC` (includes `anon`)** — no `REVOKE` |
| `handle_new_user()` (`0001:144`) | `public` | Trigger (`NEW`) | Trigger | Default `PUBLIC` (trigger only, not RPC-callable) |
| `create_team(text, text)` (`0001:244`) | `public` | Checks `v_uid`, table `CHECK` on name/slug | Returns `teams` row (includes `join_code` for creator) | **Default `PUBLIC` (`anon`)** — runtime checks `v_uid is null` |
| `request_to_join_team(text)` (`0001:271`) | `public` | Checks `v_uid`, `trim(p_identifier)` | Returns `join_requests` row | **Default `PUBLIC` (`anon`)** — runtime checks `v_uid is null` |
| `review_join_request(uuid, boolean)` (`0001:306`) | `public` | Checks `is_team_admin`, `status = 'pending'` | Returns `join_requests` row | **Default `PUBLIC` (`anon`)** — runtime checks admin |
| `accept_invite(uuid)` (`0001:337`) | `public` | Checks `v_uid`, email match, pending & not expired | Returns `invites` row | **Default `PUBLIC` (`anon`)** — runtime checks `v_uid is null` |
| `reset_join_code(uuid)` (`0001:368`) | `public` | Checks `is_team_admin` | Yes (`text` code) | **Default `PUBLIC` (`anon`)** — runtime checks admin |
| `set_member_role(uuid, uuid, text)` (`0001:384`) | `public` | Checks `is_team_admin`, role enum, last-admin guard | `void` | **Default `PUBLIC` (`anon`)** — runtime checks admin |
| `remove_team_member(uuid, uuid)` (`0001:412`) | `public` | Checks `is_team_admin`, self-check, last-admin guard | `void` | **Default `PUBLIC` (`anon`)** — runtime checks admin |
| `leave_team()` (`0001:434`) | `public` | Checks `v_uid`, last-admin guard | `void` | **Default `PUBLIC` (`anon`)** — runtime checks `v_uid is null` |
| `soft_delete_team(uuid, text)` (`0001:460`) | `public` | Checks `is_team_admin`, exact `p_confirm_name` | `void` | **Default `PUBLIC` (`anon`)** — runtime checks admin |
| `get_team_analytics_summary(uuid, text)` (`0004:5`) | `public` | Checks `is_team_member`; `p_tz` not validated | Yes (aggregated JSONB, no notes) | **Default `PUBLIC` (`anon`)** — runtime checks member |
| `get_team_activity_feed(uuid, int)` (`0004:97`) | `public` | Checks `is_team_member`; **`p_limit` unbounded** | Yes (no notes) | **Default `PUBLIC` (`anon`)** — runtime checks member |
| `search_team_items(uuid, text)` (`0006:127`) | `public` | Checks `is_team_member`; **`p_query` unbounded, wildcards unescaped** | Yes (respects personal/team scope) | **Default `PUBLIC` (`anon`)** — runtime checks member |
| `get_pending_join_requests(uuid)` (`0011:3`) | `''` | Checks `auth.uid()` & `is_team_admin` | Yes (omits email, returns `display_name`) | `REVOKE FROM PUBLIC; GRANT TO authenticated` |
| `enforce_task_parent_integrity()` (`0012:11`) | `''` | Trigger; enforces 1-level depth & same team/scope | Trigger | Default `PUBLIC` (trigger only) |
| `is_task_assignee(uuid)` (`0013:3`) | `''` | `p_task_id` uuid | Yes (`boolean`) | `REVOKE FROM PUBLIC; GRANT TO authenticated` |
| `consume_mail_quota(text, text, int)` (`0014:14`) | `''` | `p_limit <= 0` returns `false` | Yes (`boolean`) | `REVOKE FROM PUBLIC, authenticated, anon; GRANT TO service_role` |

---

## 4. STORAGE

Evidence: `0006_chat_vault_notifs_search.sql:66-69,106-124`, `0008_scale_indexes_storage.sql:56-125`, `0009_rls_initplan.sql:183-189`.

- **`roost-vault`** (`public = false`):
  - **Limits:** `file_size_limit = 10485760` (10 MB), `allowed_mime_types` = `application/pdf`, `image/png`, `image/jpeg`, `image/webp`, `image/gif`, `text/plain`, `text/markdown`, Office OpenXML (`docx`/`xlsx`/`pptx`), `application/zip`.
  - **Path Enforcement:** `{team_id}/{user_id}/{timestamp}-{filename}` (`src/hooks/use-vault.ts:42`).
  - **Policies:**
    - `SELECT`: `bucket_id = 'roost-vault' AND is_team_member((storage.foldername(name))[1]::uuid)`.
    - `INSERT`: `is_team_member(folder[1]::uuid) AND folder[2] = auth.uid()::text`.
    - `DELETE`: `folder[2] = auth.uid()::text OR is_team_admin(folder[1]::uuid)`.
    - `UPDATE`: None (prevents overwrite).
  - **Can a stranger list or read another team's paths?** **No** — `SELECT` requires `is_team_member(folder[1]::uuid)`. (Note: `roost-vault` policies lack the UUID regex guard before `::uuid`, so non-UUID folder prefixes raise a Postgres cast error rather than returning `false`.)
- **`avatars`** (`public = false`):
  - **Limits:** `file_size_limit = 2097152` (2 MB), `allowed_mime_types` = `image/png`, `image/jpeg`, `image/webp`.
  - **Path Enforcement:** `{user_id}/avatar.webp` (`src/routes/profile.tsx:105`).
  - **Policies:** `SELECT` allows own `auth.uid()` or `shares_team_with(folder[1]::uuid)` (with UUID regex guard); `INSERT`/`UPDATE`/`DELETE` restricted to `folder[1] = auth.uid()::text`.
  - **Can a stranger list or read another team's paths?** **No** — `shares_team_with()` returns `false` for non-teammates.

---

## 5. EDGE FUNCTIONS (`supabase/functions/send-email/`)

Evidence: `supabase/functions/send-email/index.ts`, `policy.ts`, `provider.ts`.
- **JWT Check:** Requires `Authorization` header (`index.ts:29-35`) and verifies user via `userClient.auth.getUser()` (`index.ts:50-62`).
- **Role Check:** Checks `team_members.role === "admin"` via `service_role` client (`index.ts:78-86`). Does **not** check `teams.deleted_at is null`.
- **Input Validation:** Only checks truthiness of `recipientEmail`, `subject`, `text`, `teamId`, `type`, and `type === "invite"` (`policy.ts:64-74`). **Missing:** email format/CRLF validation, length bounds on `subject`/`text`, verification that `recipientEmail` has a pending invite in `public.invites` for `teamId`.
- **24h Dedupe Bug:** `0007_email_logs.sql:8` restricts `template` to `('team_invite', 'join_approved', 'join_denied', 'announcement')`, but `policy.ts:139` inserts `template: "invite"` and `index.ts:92` queries `.eq("template", "invite")`. The `INSERT` fails the `CHECK` constraint silently (error unchecked), so 24h dedupe never triggers.
- **CORS:** `Access-Control-Allow-Origin: *` (`index.ts:6`).
- **Error Leakage:** Returns `"EMAIL_USER / EMAIL_PASS secrets not set"` (`index.ts:44`), raw `err.message` on 500 (`index.ts:137`), and raw SMTP `res.error` on 502 (`policy.ts:148`).

---

## 6. CLIENT

Evidence commands:
```powershell
Get-ChildItem -Recurse -File "c:\Roost Project\Updated_Project\src" | Select-String -Pattern "service_role|SUPABASE_SERVICE|eyJhbGciOi|sk_live|sk_test|EMAIL_PASS|SECRET" -CaseSensitive:$false
Get-ChildItem -Recurse -File "c:\Roost Project\Updated_Project\dist" | Select-String -Pattern "eyJhbGciOi|service_role|SUPABASE_SERVICE|EMAIL_PASS|sk_live" -CaseSensitive:$false
Get-ChildItem -Recurse -File "c:\Roost Project\Updated_Project\src" | Select-String -Pattern "dangerouslySetInnerHTML|innerHTML|outerHTML|document\.write|localStorage|sessionStorage"
```
- **Secrets in `src/`, `.env.example`, `dist/`:** **0 matches** for `service_role`, `SUPABASE_SERVICE`, `EMAIL_PASS`, `sk_live`, or `eyJhbGciOi` in `src/` and `dist/`. `.env.example` contains only placeholder strings (`your-anon-key`, `your-password`).
- **`localStorage` / `sessionStorage` contents:**
  - `roost-auth-storage` (`"local"` or `"session"`) in `src/lib/supabase.ts:6,34`
  - Supabase auth session JSON (JWT + refresh token) in `localStorage` or `sessionStorage` (`src/lib/supabase.ts:14-31`)
  - `roost-theme` (`src/lib/theme.tsx:21`)
  - Reminder IDs in `src/lib/reminder-runner.ts:10,19`
- **HTML Injection:** **0 occurrences** of `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, or `document.write` in `src/`. However, `src/hooks/use-vault.ts:70` passes unvalidated `item.url` to `window.open(item.url, "_blank", "noopener,noreferrer")`.

---

## 7. ABUSE

- **Unauthenticated RPCs:** None leak data (`is_team_member` / `is_team_admin` return `false`, others raise `'Not authenticated'` or `'Access denied'`), though `REVOKE FROM PUBLIC/anon` is missing on 15 `SECURITY DEFINER` functions.
- **Unbounded Inputs:** `get_team_activity_feed(p_team_id, p_limit)` has no upper bound on `p_limit`; `search_team_items(p_team_id, p_query)` has no length limit on `p_query` and does not escape `ILIKE` wildcards (`%`, `_`).
- **Signup / Auth Rate Limits:** Client has Turnstile widget (`TurnstileBox` only active if `VITE_CAPTCHA_SITE_KEY` is set) and 60s resend cooldown (`src/lib/password-flow.ts:2`). Server-side Supabase Auth rate limits cannot be verified from repo files.
- **Team Creation:** Limited only by `team_members_user_id_key` (`unique(user_id)` — 1 active team per user), but a user can `create_team` -> `soft_delete_team` -> `leave_team`/repeat without rate limit.
- **Join Requests & Join-Code Guessing:** `join_code` is 8 hex characters (`32` bits = $4.29 \times 10^9$ combinations via `gen_random_uuid()`). `request_to_join_team(p_identifier)` accepts **both** `slug` (`^[a-z0-9-]{3,30}$`) and `join_code`, has **no attempt rate limit**, and returns `'Team not found'` vs creating a request (which the user can immediately cancel via `join_requests_cancel_own` and retry).
- **Invite Spam:** `send-email` has DB-backed daily quotas (`MAIL_GLOBAL_DAILY=100`, `MAIL_USER_DAILY=20`, `MAIL_TEAM_DAILY=20`, `MAIL_RECIPIENT_DAILY=2`, `MAIL_IP_DAILY=30`), but arbitrary `subject`/`text` from any team admin + broken 24h dedupe (`"invite"` vs `'team_invite'`) weaken abuse protection.

---

## 8. DEMO OR DEBUG CODE PATHS

Evidence command:
```powershell
Get-ChildItem -Recurse -File "c:\Roost Project\Updated_Project\src" -Exclude "*.test.ts" | Select-String -Pattern "\b(demo|mock|fake|stub|bypass|debug|DEV|localhost|127\.0\.0\.1|TODO|FIXME|console\.log)\b" -CaseSensitive:$false
```
- **`src/lib/route-guard.ts:1-4`:** Contains `// Route guard stub for M0; M1 wires real Supabase auth + team membership checks.` returning `{ allow: true }`, called from `src/routes/__root.tsx:22`.
- **`src-tauri/tauri.conf.json:24-29`:** Contains placeholder updater endpoint `https://github.com/OWNER/roost-releases/releases/latest/download/latest.json` and empty `"pubkey": ""`.
- No demo login buttons, hardcoded bypass tokens, or `console.log` debug dumps were found in `src/`.

---

## 9. DEPENDENCY AUDIT (`npm audit`)

Evidence commands (run in `c:\Roost Project\Updated_Project`):
- `npm audit --omit=dev`: **`found 0 vulnerabilities`** (exit code `0`).
- `npm audit` (all dependencies): **`1 high severity vulnerability`** (exit code `1`) in `node_modules/tar` (`<=8.0.1`, dev/build dependency; fixable via `npm audit fix`).

---

## What Could Not Be Verified

1. **Live Supabase Auth & Project Settings:** `supabase/config.toml` is not in `Updated_Project`, so server-side GoTrue settings (JWT expiry, refresh token rotation/reuse interval, OTP expiry & attempt limits, email/signup rate limits, whether Turnstile CAPTCHA is enforced server-side, and whether `VITE_CAPTCHA_SITE_KEY` is configured in production) could not be verified.
2. **Live Database State & Grants:** Whether all migrations `0001`–`0014` are applied in the linked Supabase project, and whether any out-of-band `GRANT`/`REVOKE` or RLS changes exist on the live DB, was not verified (read-only local inspection only).
3. **Deployed Edge Function Secrets & Environment:** Production values of `MAIL_ENABLED`, `MAIL_GLOBAL_DAILY`, `EMAIL_USER`, `EMAIL_PASS`, and whether `verify_jwt` is enabled on `send-email` in `supabase/config.toml` / Supabase Dashboard could not be verified.
4. **Live `dist/` vs `.env`:** `dist/` in the workspace had no `eyJhbGciOi` matches (likely built without `.env` or with placeholder/empty env); actual CI/production build artifacts were not inspected.
