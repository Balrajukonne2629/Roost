# Roost v1 — Database Design

Every table has Row Level Security (RLS) enabled. Every team-owned table has `team_id`. Applied migrations are never edited; changes are added as new migrations.

---

## Helper Functions (RLS & Integrity)

- `public.is_team_member(p_team_id uuid)` — `SECURITY DEFINER`, `STABLE`, returns `true` if `auth.uid()` is in `team_members` for `p_team_id` and the team is not soft-deleted (`deleted_at is null`).
- `public.is_team_admin(p_team_id uuid)` — `SECURITY DEFINER`, `STABLE`, returns `true` if `auth.uid()` has `role = 'admin'` in `team_members` for `p_team_id` and the team is not soft-deleted.
- `public.shares_team_with(p_user_id uuid)` — `SECURITY DEFINER`, `STABLE`, returns `true` if `auth.uid()` and `p_user_id` belong to the same active team.

---

## M1 Tables (Migration `0001_auth_and_teams.sql`)

### 1. `profiles`
- `id uuid primary key references auth.users(id) on delete cascade`
- `email text not null`
- `full_name text not null default ''`
- `department text not null default ''`
- `semester text not null default ''`
- `about text not null default ''`
- `avatar_url text`
- `timezone text not null default 'UTC'`
- `daily_study_goal_hours numeric(4,2) not null default 2`
- `created_at timestamptz not null default now()`
- `updated_at timestamptz not null default now()`
- **RLS:** Select own row or teammate's row (`shares_team_with(id)`). Insert/Update own row only (`auth.uid() = id`).
- **Trigger:** `handle_new_user()` on `auth.users` insert creates the `profiles` row automatically.

### 2. `teams`
- `id uuid primary key default gen_random_uuid()`
- `slug text not null unique check (slug ~ '^[a-z0-9-]{3,30}$')`
- `name text not null check (char_length(trim(name)) between 1 and 80)`
- `join_code text not null unique`
- `created_by uuid not null references public.profiles(id)`
- `deleted_at timestamptz` (soft delete; recoverable by admin for 30 days)
- `created_at timestamptz not null default now()`
- `updated_at timestamptz not null default now()`
- **RLS:**
  - Select: `is_team_member(id)` (no team listing/search; `R-TEAM-04`).
  - Update: `is_team_admin(id)` (`name`, `join_code`, `deleted_at`).
  - Creation & soft-delete/restore go through `SECURITY DEFINER` RPCs (`create_team`, `soft_delete_team`, `restore_team`) to enforce one-team-per-user and confirmation rules atomically.

### 3. `team_members`
- `team_id uuid not null references public.teams(id) on delete cascade`
- `user_id uuid not null unique references public.profiles(id) on delete cascade` (enforces max 1 team per user in DB, `R-TEAM-02`)
- `role text not null check (role in ('member', 'admin')) default 'member'`
- `joined_at timestamptz not null default now()`
- `primary key (team_id, user_id)`
- **RLS:**
  - Select: `is_team_member(team_id)`.
  - Mutations: via `SECURITY DEFINER` RPCs (`set_member_role`, `remove_team_member`, `leave_team`, `approve_join_request`, `accept_invite`) so the **last-admin invariant** (`R-TEAM-08`, `R-TEAM-09`) is enforced atomically in Postgres.

### 4. `join_requests`
- `id uuid primary key default gen_random_uuid()`
- `team_id uuid not null references public.teams(id) on delete cascade`
- `user_id uuid not null references public.profiles(id) on delete cascade`
- `status text not null check (status in ('pending', 'approved', 'denied', 'cancelled')) default 'pending'`
- `created_at timestamptz not null default now()`
- `reviewed_by uuid references public.profiles(id)`
- `reviewed_at timestamptz`
- **Unique partial index:** `unique (user_id) where status = 'pending'` (at most 1 pending request per user, `R-TEAM-03`).
- **RLS:**
  - Select: own requests (`auth.uid() = user_id`) or `is_team_admin(team_id)`.
  - Update: requester can cancel own pending request (`status = 'cancelled'`); admin approves/denies via RPCs (`approve_join_request`, `deny_join_request`).
  - Insert: via RPC `request_to_join_team(p_identifier text)` (matches `teams.slug` or `teams.join_code` without exposing `teams` list).

### 5. `invites`
- `id uuid primary key default gen_random_uuid()`
- `team_id uuid not null references public.teams(id) on delete cascade`
- `email text not null` (stored lowercase)
- `invited_by uuid not null references public.profiles(id)`
- `status text not null check (status in ('pending', 'accepted', 'declined', 'expired')) default 'pending'`
- `expires_at timestamptz not null default (now() + interval '14 days')` (`R-TEAM-06`)
- `created_at timestamptz not null default now()`
- **RLS:**
  - Select: `is_team_admin(team_id)` or `lower(email) = lower((select email from public.profiles where id = auth.uid()))`.
  - Insert: `is_team_admin(team_id)`.
  - Update: invitee can decline own pending invite; accept goes through RPC `accept_invite(p_invite_id uuid)`.

---

## Future Milestones (Entities Reserved)

- **M2:** `activities`, `study_sessions` (keep `team_id` nullable/preserved on leave per `R-TEAM-11`), `session_events`, `goals`, `team_goals`.
- **M5:** `projects`, `project_members`, `tasks`, `task_assignees`, `calendar_events`.
- **M6:** `chat_messages`, `chat_reactions`, `chat_reads`, `announcements`, `vault_items`, `notifications`, `notification_preferences`.
- **M7:** `app_releases`.
