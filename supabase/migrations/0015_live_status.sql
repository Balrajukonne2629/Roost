-- Migration 0015: Team live_status presence + owner-only session_events

create table public.live_status (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  state text not null check (state in ('studying', 'break', 'paused', 'idle')),
  activity_id uuid references public.activities(id) on delete set null,
  activity_name text,
  state_since timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index live_status_team_idx on public.live_status (team_id);

-- Enforce immutable user_id/team_id on UPDATE, copy activity_name from team's activities row, and set updated_at
create or replace function public.live_status_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_act_name text;
begin
  if tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id or new.team_id is distinct from old.team_id then
      raise exception 'user_id and team_id are immutable' using errcode = '42501';
    end if;
  end if;

  if new.activity_id is not null then
    select a.name into v_act_name
    from public.activities a
    where a.id = new.activity_id
      and a.team_id = new.team_id;
    if not found then
      raise exception 'Activity does not belong to team' using errcode = '23503';
    end if;
    new.activity_name := v_act_name;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create trigger live_status_before_write_trg
  before insert or update on public.live_status
  for each row execute function public.live_status_before_write();

-- Delete live_status row when a member leaves or is removed from a team
create or replace function public.cleanup_live_status_on_member_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.live_status
  where user_id = old.user_id
    and team_id = old.team_id;
  return old;
end;
$$;

create trigger team_members_cleanup_live_status
  after delete on public.team_members
  for each row execute function public.cleanup_live_status_on_member_delete();

-- Enable RLS
alter table public.live_status enable row level security;

create policy "live_status_select_team"
  on public.live_status for select to public
  using (public.is_team_member(team_id));

create policy "live_status_insert_own"
  on public.live_status for insert to public
  with check (
    user_id = (select auth.uid())
    and public.is_team_member(team_id)
  );

create policy "live_status_update_own"
  on public.live_status for update to public
  using (
    user_id = (select auth.uid())
    and public.is_team_member(team_id)
  )
  with check (
    user_id = (select auth.uid())
    and public.is_team_member(team_id)
  );

create policy "live_status_delete_own"
  on public.live_status for delete to public
  using (user_id = (select auth.uid()));

-- Add to supabase_realtime publication
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'live_status'
  ) then
    alter publication supabase_realtime add table public.live_status;
  end if;
end $$;

-- Lock session_events SELECT to owner only
drop policy if exists "session_events_select_team_or_owner" on public.session_events;
create policy "session_events_select_owner"
  on public.session_events for select to public
  using (user_id = (select auth.uid()));
