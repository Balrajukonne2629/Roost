-- Migration 0003: Activities, study_sessions, session_events, goals, team_goals + RLS

-- 1. Activities (normalized per team)
create table public.activities (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  normalized_key text not null check (char_length(normalized_key) between 1 and 80),
  color text,
  created_at timestamptz not null default now(),
  unique (team_id, normalized_key)
);

-- 2. Study sessions (client-generated deterministic id; owner-only RLS protects notes & enforces R-SESS-04)
create table public.study_sessions (
  id uuid primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  activity_id uuid references public.activities(id) on delete set null,
  subject text not null check (char_length(trim(subject)) between 1 and 120),
  started_at timestamptz not null,
  ended_at timestamptz not null check (ended_at > started_at),
  focus_seconds integer not null check (focus_seconds > 0 and focus_seconds <= 21600),
  break_seconds integer not null default 0 check (break_seconds >= 0),
  break_count integer not null default 0 check (break_count >= 0),
  notes text,
  edited_at timestamptz,
  created_at timestamptz not null default now()
);

create index study_sessions_user_started_idx on public.study_sessions (user_id, started_at desc);
create index study_sessions_team_started_idx on public.study_sessions (team_id, started_at desc);

-- 3. Session events (append-only timer state machine transitions)
create table public.session_events (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  event_type text not null check (event_type in ('start', 'break', 'resume', 'stop')),
  subject text not null check (char_length(trim(subject)) between 1 and 120),
  activity_id uuid references public.activities(id) on delete set null,
  occurred_at timestamptz not null default now(),
  seq integer not null check (seq >= 0),
  unique (session_id, seq)
);

create index session_events_user_occurred_idx on public.session_events (user_id, occurred_at desc);
create index session_events_team_occurred_idx on public.session_events (team_id, occurred_at desc);

-- 4. Personal goals (private to owner)
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  kind text not null check (kind in ('weekly_hours', 'monthly_hours', 'activity_hours')),
  activity_id uuid references public.activities(id) on delete set null,
  target_hours numeric(6,2) not null check (target_hours > 0),
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on),
  archived_at timestamptz,
  created_at timestamptz not null default now()
);

-- 5. Team goals (weekly hours, admin-managed)
create table public.team_goals (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null unique references public.teams(id) on delete cascade,
  weekly_target_hours numeric(6,2) not null check (weekly_target_hours > 0),
  updated_by uuid not null references public.profiles(id),
  updated_at timestamptz not null default now()
);

create trigger team_goals_touch_updated_at
  before update on public.team_goals
  for each row execute function public.touch_updated_at();

-- Enable RLS
alter table public.activities enable row level security;
alter table public.study_sessions enable row level security;
alter table public.session_events enable row level security;
alter table public.goals enable row level security;
alter table public.team_goals enable row level security;

-- Activities RLS
create policy "activities_select_team"
  on public.activities for select
  using (public.is_team_member(team_id));

create policy "activities_insert_team"
  on public.activities for insert
  with check (public.is_team_member(team_id) and auth.uid() = user_id);

create policy "activities_update_team"
  on public.activities for update
  using (public.is_team_member(team_id))
  with check (public.is_team_member(team_id));

-- Study sessions RLS (owner-only read/write; survives leaving team per R-TEAM-11)
create policy "study_sessions_select_owner"
  on public.study_sessions for select
  using (auth.uid() = user_id);

create policy "study_sessions_insert_owner"
  on public.study_sessions for insert
  with check (auth.uid() = user_id and public.is_team_member(team_id));

create policy "study_sessions_update_owner"
  on public.study_sessions for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "study_sessions_delete_owner"
  on public.study_sessions for delete
  using (auth.uid() = user_id);

-- Session events RLS (team-visible for live presence; owner-only insert)
create policy "session_events_select_team_or_owner"
  on public.session_events for select
  using (auth.uid() = user_id or public.is_team_member(team_id));

create policy "session_events_insert_owner"
  on public.session_events for insert
  with check (auth.uid() = user_id and public.is_team_member(team_id));

-- Personal goals RLS (strictly private to owner)
create policy "goals_all_owner"
  on public.goals for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id and public.is_team_member(team_id));

-- Team goals RLS
create policy "team_goals_select_team"
  on public.team_goals for select
  using (public.is_team_member(team_id));

create policy "team_goals_insert_admin"
  on public.team_goals for insert
  with check (public.is_team_admin(team_id) and updated_by = auth.uid());

create policy "team_goals_update_admin"
  on public.team_goals for update
  using (public.is_team_admin(team_id))
  with check (public.is_team_admin(team_id) and updated_by = auth.uid());
