begin;

alter table public.team_members drop constraint team_members_user_id_key;
create index team_members_user_id_idx on public.team_members (user_id);

drop index public.join_requests_one_pending_per_user;
create unique index join_requests_one_pending_per_user
  on public.join_requests (user_id, team_id) where status = 'pending';

-- AFTER triggers include the new row. The pair constraints handle duplicates first.
-- Relies on READ COMMITTED: the count gets a fresh snapshot after the advisory lock.
create function public.enforce_team_capacity()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
  if tg_table_name = 'team_members' then
    if (select count(*) from public.team_members where user_id = new.user_id) > 5 then
      raise exception 'Maximum of 5 team memberships reached';
    end if;
  elsif (select count(*) from public.join_requests
         where user_id = new.user_id and status = 'pending') > 5 then
    raise exception 'Maximum of 5 pending join requests reached';
  end if;
  return new;
end;
$$;

create trigger team_members_capacity
after insert or update of user_id on public.team_members
for each row execute function public.enforce_team_capacity();

create trigger join_requests_capacity
after insert or update of status, user_id on public.join_requests
for each row when (new.status = 'pending')
execute function public.enforce_team_capacity();

CREATE OR REPLACE FUNCTION public.create_team(p_name text, p_slug text)
 RETURNS public.teams
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_team public.teams;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;

  insert into public.teams (name, slug, join_code, created_by)
  values (trim(p_name), lower(trim(p_slug)), public.generate_join_code(), v_uid)
  returning * into v_team;

  insert into public.team_members (team_id, user_id, role)
  values (v_team.id, v_uid, 'admin');

  return v_team;
end;
$function$;

CREATE OR REPLACE FUNCTION public.accept_invite(p_invite_id uuid)
 RETURNS public.invites
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_email text := lower(coalesce((select auth.jwt() ->> 'email'), ''));
  v_inv public.invites;
  v_deleted_at timestamptz;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;

  select * into v_inv from public.invites where id = p_invite_id for update;
  if v_inv.id is null then raise exception 'Invite not found'; end if;
  if v_email = '' or lower(v_inv.email) <> v_email then
    raise exception 'Not your invite';
  end if;
  if v_inv.status <> 'pending' or v_inv.expires_at < now() then
    raise exception 'Invite is no longer valid';
  end if;

  select t.deleted_at into v_deleted_at
  from public.teams t
  where t.id = v_inv.team_id
  for share;
  if not found or v_deleted_at is not null then
    raise exception 'Team not found';
  end if;

  if exists (select 1 from public.team_members
             where user_id = v_uid and team_id = v_inv.team_id) then
    raise exception 'Already a member of this team';
  end if;

  update public.invites set status = 'accepted' where id = v_inv.id returning * into v_inv;
  insert into public.team_members (team_id, user_id, role) values (v_inv.team_id, v_uid, 'member');
  delete from public.join_requests
  where user_id = v_uid and team_id = v_inv.team_id and status = 'pending';
  return v_inv;
end;
$function$;

CREATE OR REPLACE FUNCTION public.request_to_join_team(p_identifier text)
 RETURNS public.join_requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_code text := upper(trim(p_identifier));
  v_team_id uuid;
  v_req public.join_requests;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select id into v_team_id
  from public.teams
  where deleted_at is null
    and join_code = v_code;

  if v_team_id is null then
    raise exception 'Invalid join code';
  end if;

  if exists (
    select 1 from public.team_members
    where user_id = v_uid and team_id = v_team_id
  ) then
    raise exception 'Already a member of this team';
  end if;

  insert into public.join_requests (
    team_id, user_id, status
  )
  values (
    v_team_id, v_uid, 'pending'
  )
  returning * into v_req;

  return v_req;
end;
$function$;

create function public.leave_team(p_team_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  if not public.is_team_member(p_team_id) then raise exception 'Not in this team'; end if;

  perform 1 from public.teams where id = p_team_id and deleted_at is null for update;
  if not found then raise exception 'Team not found'; end if;

  select role into v_role from public.team_members
  where team_id = p_team_id and user_id = v_uid for update;
  if not found then raise exception 'Not in this team'; end if;

  if v_role = 'admin' and not exists (
    select 1 from public.team_members
    where team_id = p_team_id and role = 'admin' and user_id <> v_uid
  ) then
    raise exception 'Last admin must promote another admin or delete the team before leaving';
  end if;

  delete from public.team_members where team_id = p_team_id and user_id = v_uid;
end;
$$;

create or replace function public.leave_team()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_teams uuid[];
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  select array_agg(team_id) into v_teams from public.team_members where user_id = v_uid;
  if cardinality(v_teams) is distinct from 1 then raise exception 'Specify team'; end if;
  perform public.leave_team(v_teams[1]);
end;
$$;

revoke execute on function public.leave_team(), public.leave_team(uuid) from public, anon;
grant execute on function public.leave_team(), public.leave_team(uuid) to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'activities', 'chat_messages', 'invites', 'join_requests', 'task_comments',
    'team_goals', 'session_events', 'team_members'
  ] loop
    execute format(
      'create trigger %I before update on public.%I
       for each row execute function public.prevent_team_id_change()',
      t || '_prevent_team_id_change', t
    );
  end loop;
end;
$$;

-- Preserve the nested ON DELETE SET NULL action from 0007.
create trigger email_logs_prevent_team_id_change
before update on public.email_logs
for each row when (new.team_id is not null or pg_trigger_depth() = 0)
execute function public.prevent_team_id_change();

create function public.reject_parent_change()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception '% is immutable', tg_argv[0] using errcode = '42501';
end;
$$;

revoke execute on function public.enforce_team_capacity(), public.reject_parent_change()
from public, anon;

create trigger project_members_prevent_project_change
before update on public.project_members
for each row when (old.project_id is distinct from new.project_id)
execute function public.reject_parent_change('project_id');

create trigger task_assignees_prevent_task_change
before update on public.task_assignees
for each row when (old.task_id is distinct from new.task_id)
execute function public.reject_parent_change('task_id');

create trigger chat_reactions_prevent_message_change
before update on public.chat_reactions
for each row when (old.message_id is distinct from new.message_id)
execute function public.reject_parent_change('message_id');

commit;
