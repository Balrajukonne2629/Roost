-- Migration 0001: Auth, profiles, teams, team_members, join_requests, invites + RLS
create extension if not exists pgcrypto;

-- 1. Profiles
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  department text not null default '',
  semester text not null default '',
  about text not null default '',
  avatar_url text,
  timezone text not null default 'UTC',
  daily_study_goal_hours numeric(4,2) not null default 2 check (daily_study_goal_hours > 0 and daily_study_goal_hours <= 24),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Teams
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,30}$'),
  name text not null check (char_length(trim(name)) between 1 and 80),
  join_code text not null unique,
  created_by uuid not null references public.profiles(id),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Team members (max 1 team per user enforced by unique(user_id))
create table public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('member', 'admin')),
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);

-- 4. Join requests (max 1 pending request per user)
create table public.join_requests (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'denied', 'cancelled')),
  created_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz
);

create unique index join_requests_one_pending_per_user
  on public.join_requests (user_id)
  where status = 'pending';

-- 5. Invites (14-day expiry)
create table public.invites (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  email text not null,
  invited_by uuid not null references public.profiles(id),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'expired')),
  expires_at timestamptz not null default (now() + interval '14 days'),
  created_at timestamptz not null default now()
);

create unique index invites_one_pending_per_team_email
  on public.invites (team_id, lower(email))
  where status = 'pending';

-- Helper functions (SECURITY DEFINER to avoid recursive RLS)
create or replace function public.is_team_member(p_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.team_members tm
    join public.teams t on t.id = tm.team_id
    where tm.team_id = p_team_id
      and tm.user_id = auth.uid()
      and t.deleted_at is null
  );
$$;

create or replace function public.is_team_admin(p_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.team_members tm
    join public.teams t on t.id = tm.team_id
    where tm.team_id = p_team_id
      and tm.user_id = auth.uid()
      and tm.role = 'admin'
      and t.deleted_at is null
  );
$$;

create or replace function public.shares_team_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.team_members a
    join public.team_members b on a.team_id = b.team_id
    join public.teams t on t.id = a.team_id
    where a.user_id = auth.uid()
      and b.user_id = p_user_id
      and t.deleted_at is null
  );
$$;

-- Updated_at trigger
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

create trigger teams_touch_updated_at
  before update on public.teams
  for each row execute function public.touch_updated_at();

-- Auto-create profile on auth.users insert
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'full_name', '')
  )
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Enable RLS
alter table public.profiles enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.join_requests enable row level security;
alter table public.invites enable row level security;

-- Profiles policies
create policy "profiles_select_self_or_teammate"
  on public.profiles for select
  using (auth.uid() = id or public.shares_team_with(id));

create policy "profiles_insert_self"
  on public.profiles for insert
  with check (auth.uid() = id);

create policy "profiles_update_self"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Teams policies (no listing/search; members only)
create policy "teams_select_member"
  on public.teams for select
  using (public.is_team_member(id));

create policy "teams_update_admin"
  on public.teams for update
  using (public.is_team_admin(id))
  with check (public.is_team_admin(id));

-- Team members policies
create policy "team_members_select_member"
  on public.team_members for select
  using (public.is_team_member(team_id));

-- Join requests policies
create policy "join_requests_select_own_or_admin"
  on public.join_requests for select
  using (auth.uid() = user_id or public.is_team_admin(team_id));

create policy "join_requests_cancel_own"
  on public.join_requests for update
  using (auth.uid() = user_id and status = 'pending')
  with check (auth.uid() = user_id and status = 'cancelled');

-- Invites policies
create policy "invites_select_admin_or_invitee"
  on public.invites for select
  using (
    public.is_team_admin(team_id)
    or lower(email) = lower(coalesce((select p.email from public.profiles p where p.id = auth.uid()), ''))
  );

create policy "invites_insert_admin"
  on public.invites for insert
  with check (
    public.is_team_admin(team_id)
    and invited_by = auth.uid()
  );

create policy "invites_decline_invitee"
  on public.invites for update
  using (
    status = 'pending'
    and lower(email) = lower(coalesce((select p.email from public.profiles p where p.id = auth.uid()), ''))
  )
  with check (status = 'declined');

-- Atomic RPCs for team lifecycle
create or replace function public.generate_join_code()
returns text
language sql
volatile
as $$
  select upper(substr(encode(extensions.gen_random_bytes(5), 'hex'), 1, 8));
$$;

create or replace function public.create_team(p_name text, p_slug text)
returns public.teams
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_team public.teams;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  if exists (select 1 from public.team_members where user_id = v_uid) then
    raise exception 'Already in a team';
  end if;

  insert into public.teams (name, slug, join_code, created_by)
  values (trim(p_name), lower(trim(p_slug)), public.generate_join_code(), v_uid)
  returning * into v_team;

  insert into public.team_members (team_id, user_id, role)
  values (v_team.id, v_uid, 'admin');

  delete from public.join_requests where user_id = v_uid and status = 'pending';
  return v_team;
end;
$$;

create or replace function public.request_to_join_team(p_identifier text)
returns public.join_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_ident text := trim(p_identifier);
  v_team_id uuid;
  v_req public.join_requests;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  if exists (select 1 from public.team_members where user_id = v_uid) then
    raise exception 'Already in a team';
  end if;

  select id into v_team_id
  from public.teams
  where deleted_at is null
    and (slug = lower(v_ident) or join_code = upper(v_ident))
  limit 1;

  if v_team_id is null then
    raise exception 'Team not found';
  end if;

  insert into public.join_requests (team_id, user_id, status)
  values (v_team_id, v_uid, 'pending')
  returning * into v_req;

  return v_req;
end;
$$;

create or replace function public.review_join_request(p_request_id uuid, p_approve boolean)
returns public.join_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_req public.join_requests;
begin
  select * into v_req from public.join_requests where id = p_request_id for update;
  if v_req.id is null then raise exception 'Request not found'; end if;
  if not public.is_team_admin(v_req.team_id) then raise exception 'Admin required'; end if;
  if v_req.status <> 'pending' then raise exception 'Request already reviewed'; end if;

  update public.join_requests
  set status = case when p_approve then 'approved' else 'denied' end,
      reviewed_by = v_uid,
      reviewed_at = now()
  where id = v_req.id
  returning * into v_req;

  if p_approve then
    insert into public.team_members (team_id, user_id, role)
    values (v_req.team_id, v_req.user_id, 'member');
  end if;

  return v_req;
end;
$$;

create or replace function public.accept_invite(p_invite_id uuid)
returns public.invites
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_inv public.invites;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  if exists (select 1 from public.team_members where user_id = v_uid) then
    raise exception 'Already in a team';
  end if;

  select email into v_email from public.profiles where id = v_uid;
  select * into v_inv from public.invites where id = p_invite_id for update;
  if v_inv.id is null then raise exception 'Invite not found'; end if;
  if lower(v_inv.email) <> lower(coalesce(v_email, '')) then raise exception 'Not your invite'; end if;
  if v_inv.status <> 'pending' or v_inv.expires_at < now() then
    raise exception 'Invite is no longer valid';
  end if;

  update public.invites set status = 'accepted' where id = v_inv.id returning * into v_inv;
  insert into public.team_members (team_id, user_id, role) values (v_inv.team_id, v_uid, 'member');
  delete from public.join_requests where user_id = v_uid and status = 'pending';
  return v_inv;
end;
$$;

create or replace function public.reset_join_code(p_team_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := public.generate_join_code();
begin
  if not public.is_team_admin(p_team_id) then raise exception 'Admin required'; end if;
  update public.teams set join_code = v_code where id = p_team_id and deleted_at is null;
  if not found then raise exception 'Team not found'; end if;
  return v_code;
end;
$$;

create or replace function public.set_member_role(p_team_id uuid, p_user_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin_count int;
begin
  if not public.is_team_admin(p_team_id) then raise exception 'Admin required'; end if;
  if p_role not in ('member', 'admin') then raise exception 'Invalid role'; end if;

  if p_role = 'member' then
    select count(*) into v_admin_count
    from public.team_members
    where team_id = p_team_id and role = 'admin';
    if v_admin_count <= 1 and exists (
      select 1 from public.team_members where team_id = p_team_id and user_id = p_user_id and role = 'admin'
    ) then
      raise exception 'Cannot demote the last admin';
    end if;
  end if;

  update public.team_members set role = p_role where team_id = p_team_id and user_id = p_user_id;
  if not found then raise exception 'Member not found'; end if;
end;
$$;

create or replace function public.remove_team_member(p_team_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin_count int;
begin
  if not public.is_team_admin(p_team_id) then raise exception 'Admin required'; end if;
  if p_user_id = auth.uid() then raise exception 'Use leave_team to leave'; end if;

  if exists (select 1 from public.team_members where team_id = p_team_id and user_id = p_user_id and role = 'admin') then
    select count(*) into v_admin_count from public.team_members where team_id = p_team_id and role = 'admin';
    if v_admin_count <= 1 then raise exception 'Cannot remove the last admin'; end if;
  end if;

  delete from public.team_members where team_id = p_team_id and user_id = p_user_id;
  if not found then raise exception 'Member not found'; end if;
end;
$$;

create or replace function public.leave_team()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_tm public.team_members;
  v_admin_count int;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  select * into v_tm from public.team_members where user_id = v_uid;
  if v_tm.user_id is null then raise exception 'Not in a team'; end if;

  if v_tm.role = 'admin' then
    select count(*) into v_admin_count from public.team_members where team_id = v_tm.team_id and role = 'admin';
    if v_admin_count <= 1 then
      raise exception 'Last admin must promote another admin or delete the team before leaving';
    end if;
  end if;

  delete from public.team_members where team_id = v_tm.team_id and user_id = v_uid;
end;
$$;

create or replace function public.soft_delete_team(p_team_id uuid, p_confirm_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  if not public.is_team_admin(p_team_id) then raise exception 'Admin required'; end if;
  select name into v_name from public.teams where id = p_team_id and deleted_at is null;
  if v_name is null then raise exception 'Team not found'; end if;
  if trim(p_confirm_name) <> v_name then raise exception 'Team name confirmation does not match'; end if;

  update public.teams set deleted_at = now() where id = p_team_id;
end;
$$;
