-- Migration 0005: Projects, Tasks, Task Assignees/Comments, Calendar Events + RLS

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  description text not null default '',
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.project_members (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (project_id, user_id)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  creator_id uuid not null references public.profiles(id) on delete cascade,
  scope text not null default 'team' check (scope in ('personal', 'team')),
  title text not null check (char_length(trim(title)) between 1 and 160),
  notes text not null default '',
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  progress integer not null default 0 check (progress between 0 and 100),
  due_date timestamptz,
  position integer not null default 0,
  subtasks jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger tasks_touch_updated_at
  before update on public.tasks
  for each row execute function public.touch_updated_at();

create table public.task_assignees (
  task_id uuid not null references public.tasks(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (task_id, user_id)
);

create table public.task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) >= 1),
  created_at timestamptz not null default now()
);

create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  creator_id uuid not null references public.profiles(id) on delete cascade,
  visibility text not null default 'team' check (visibility in ('personal', 'team')),
  title text not null check (char_length(trim(title)) between 1 and 160),
  description text,
  event_type text not null default 'study_group',
  location text,
  color text not null default '#3b82f6',
  reminder_minutes integer,
  starts_at timestamptz not null,
  ends_at timestamptz,
  recurrence_rule text check (recurrence_rule in ('daily', 'weekdays', 'weekly', 'monthly', 'yearly')),
  recurrence_interval integer default 1,
  recurrence_days text[],
  recurrence_end_date timestamptz,
  recurrence_count integer,
  recurrence_exceptions text[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger calendar_events_touch_updated_at
  before update on public.calendar_events
  for each row execute function public.touch_updated_at();

alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.tasks enable row level security;
alter table public.task_assignees enable row level security;
alter table public.task_comments enable row level security;
alter table public.calendar_events enable row level security;

-- Projects RLS
create policy "projects_select_team" on public.projects for select using (public.is_team_member(team_id));
create policy "projects_insert_team" on public.projects for insert with check (public.is_team_member(team_id) and created_by = auth.uid());
create policy "projects_delete_owner_or_admin" on public.projects for delete using (created_by = auth.uid() or public.is_team_admin(team_id));

create policy "project_members_select_team" on public.project_members for select
  using (exists (select 1 from public.projects p where p.id = project_id and public.is_team_member(p.team_id)));
create policy "project_members_manage_team" on public.project_members for all
  using (exists (select 1 from public.projects p where p.id = project_id and public.is_team_member(p.team_id)))
  with check (exists (select 1 from public.projects p where p.id = project_id and public.is_team_member(p.team_id)));

-- Tasks RLS
create policy "tasks_select_scope" on public.tasks for select
  using (
    (scope = 'personal' and creator_id = auth.uid())
    or (scope = 'team' and public.is_team_member(team_id))
  );

create policy "tasks_insert_team" on public.tasks for insert
  with check (creator_id = auth.uid() and public.is_team_member(team_id));

create policy "tasks_update_owner_admin_or_assignee" on public.tasks for update
  using (
    (scope = 'personal' and creator_id = auth.uid())
    or (scope = 'team' and public.is_team_member(team_id) and (
      creator_id = auth.uid()
      or public.is_team_admin(team_id)
      or exists (select 1 from public.task_assignees ta where ta.task_id = id and ta.user_id = auth.uid())
    ))
  );

create policy "tasks_delete_owner_or_admin" on public.tasks for delete
  using (
    (scope = 'personal' and creator_id = auth.uid())
    or (scope = 'team' and (creator_id = auth.uid() or public.is_team_admin(team_id)))
  );

create policy "task_assignees_team" on public.task_assignees for all
  using (exists (select 1 from public.tasks t where t.id = task_id and public.is_team_member(t.team_id)))
  with check (exists (select 1 from public.tasks t where t.id = task_id and public.is_team_member(t.team_id)));

create policy "task_comments_team" on public.task_comments for all
  using (public.is_team_member(team_id))
  with check (public.is_team_member(team_id) and user_id = auth.uid());

-- Calendar events RLS
create policy "calendar_select_visibility" on public.calendar_events for select
  using (
    (visibility = 'personal' and creator_id = auth.uid())
    or (visibility = 'team' and public.is_team_member(team_id))
  );

create policy "calendar_insert_team" on public.calendar_events for insert
  with check (creator_id = auth.uid() and public.is_team_member(team_id));

create policy "calendar_update_owner_or_admin" on public.calendar_events for update
  using (
    (visibility = 'personal' and creator_id = auth.uid())
    or (visibility = 'team' and (creator_id = auth.uid() or public.is_team_admin(team_id)))
  );

create policy "calendar_delete_owner_or_admin" on public.calendar_events for delete
  using (
    (visibility = 'personal' and creator_id = auth.uid())
    or (visibility = 'team' and (creator_id = auth.uid() or public.is_team_admin(team_id)))
  );
