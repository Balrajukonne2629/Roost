begin;

create table public.active_sessions (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  session_id uuid not null unique,
  subject text not null check (char_length(trim(subject)) between 1 and 120),
  activity_id uuid references public.activities(id) on delete set null,
  started_at timestamptz not null,
  state text not null check (state in ('studying','break')),
  state_since timestamptz not null check (state_since >= started_at),
  breaks interval not null default interval '0',
  break_count integer not null default 0,
  seq integer not null default 0
);

alter table public.active_sessions enable row level security;
revoke all on public.active_sessions from public, anon, authenticated;
grant select on public.active_sessions to authenticated;
create policy active_sessions_owner on public.active_sessions
for select to authenticated using (user_id = (select auth.uid()));
create trigger active_sessions_team_lock before update on public.active_sessions
for each row execute function public.prevent_team_id_change();
alter publication supabase_realtime add table public.active_sessions;

revoke insert, update on public.live_status from authenticated;

-- 0015 stamps every write. Use wall time even within a long transaction.
CREATE OR REPLACE FUNCTION public.live_status_before_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  new.updated_at := clock_timestamp();
  return new;
end;
$function$;

-- Legacy clients may submit a start. Route it through the same server state machine.
alter policy session_events_insert_owner on public.session_events
with check (user_id = (select auth.uid()) and public.is_team_member(team_id)
            and event_type = 'start' and seq = 0);

-- Reserve each active ID against manual history writes, including concurrent ones.
create function public.guard_active_id() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.id::text, 42));
  if exists (select from public.active_sessions where session_id = new.id) then
    raise exception 'Session is still running';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_active_id() from public, anon, authenticated, service_role;
create trigger guard_active_id before insert or update of id on public.study_sessions
for each row execute function public.guard_active_id();

-- Private finalizer. Caller holds the active row lock.
create function public.finish_timer(a public.active_sessions, t timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare
  b interval := a.breaks;
  f integer;
begin
  if a.state = 'break' then
    t := least(t, a.state_since + interval '2 hours');
    b := b + (t - a.state_since);
  else
    t := least(t, a.started_at + b + interval '6 hours');
  end if;
  f := greatest(1, least(21600, floor(extract(epoch from (t - a.started_at - b)))::int));
  insert into public.session_events
    (session_id,user_id,team_id,event_type,subject,activity_id,occurred_at,seq)
  values (a.session_id,a.user_id,a.team_id,'stop',a.subject,a.activity_id,t,a.seq+1);

  delete from public.active_sessions
  where user_id = a.user_id and session_id = a.session_id;
  if not found then raise exception 'Session changed'; end if;

  insert into public.study_sessions
    (id,user_id,team_id,activity_id,subject,started_at,ended_at,focus_seconds,break_seconds,break_count)
  values (a.session_id,a.user_id,a.team_id,a.activity_id,a.subject,a.started_at,
          greatest(t,a.started_at + interval '1 microsecond'),f,
          floor(extract(epoch from b))::int,a.break_count);

  delete from public.live_status where user_id = a.user_id and team_id = a.team_id;
end;
$$;
revoke all on function public.finish_timer(public.active_sessions,timestamptz)
from public, anon, authenticated, service_role;

-- Locked read, break, resume and stop. Expiration commits by returning null.
create function public.timer_step(op text, sid uuid, start_team uuid default null)
returns public.active_sessions
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  a public.active_sessions;
  t timestamptz;
  ids uuid[];
begin
  if u is null then raise exception 'Not authenticated' using errcode = '42501'; end if;
  -- A competing start can win on any of the user's five teams.
  -- Lock all teams first, then memberships, both in UUID order.
  ids := array(
    select t0.id from public.teams t0
    join public.team_members m on m.team_id = t0.id
    where m.user_id = u and t0.deleted_at is null
    order by t0.id for key share of t0
  );
  ids := array(
    select m.team_id from public.team_members m
    where m.user_id = u and m.team_id = any(ids)
    order by m.team_id for key share of m
  );
  if start_team is not null and not (start_team = any(ids)) then
    raise exception 'Team membership required' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text, 41));
  if op = 'stop' and exists (
    select from public.session_events
    where user_id = u and session_id = sid and event_type = 'stop'
  ) then return null; end if;

  -- A newly joined team may have acquired a timer while we waited.
  -- Never acquire its parent locks after the user lock.
  if exists (select from public.active_sessions
             where user_id = u and not (team_id = any(ids))) then
    raise exception 'Timer membership changed, retry' using errcode = '40001';
  end if;
  select * into a from public.active_sessions where user_id = u for update;
  if not found and op = 'read' then return null; end if;
  if a.user_id is distinct from u or
     (op <> 'read' and sid is distinct from a.session_id) then
    raise exception 'No matching session' using errcode = '42501';
  end if;
  t := greatest(clock_timestamp(), a.state_since);
  if op = 'stop'
     or (a.state = 'studying' and t >= a.started_at + a.breaks + interval '6 hours')
     or (a.state = 'break' and t >= a.state_since + interval '2 hours') then
    perform public.finish_timer(a,t);
    return null;
  end if;
  if op = 'read' then return a; end if;

  if op = 'break' and a.state = 'studying' then
    a.state := 'break';
    a.break_count := a.break_count + 1;
  elsif op = 'resume' and a.state = 'break' then
    a.state := 'studying';
    a.breaks := a.breaks + (t - a.state_since);
  else
    raise exception 'Invalid timer transition';
  end if;

  update public.active_sessions
  set state = a.state, state_since = t, breaks = a.breaks,
      break_count = a.break_count, seq = a.seq + 1
  where user_id = u and session_id = sid returning * into a;

  insert into public.session_events
    (session_id,user_id,team_id,event_type,subject,activity_id,occurred_at,seq)
  values (sid,u,a.team_id,op,a.subject,a.activity_id,t,a.seq);
  update public.live_status set state = a.state, state_since = t
  where user_id = u and team_id = a.team_id;
  return a;
end;
$$;
revoke all on function public.timer_step(text,uuid,uuid) from public, anon, authenticated, service_role;

create function public.prepare_timer_start() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  a public.active_sessions;
begin
  if u is null or new.user_id is distinct from u or not public.is_team_member(new.team_id) then
    raise exception 'Team membership required' using errcode = '42501';
  end if;
  if new.activity_id is not null and not exists (
    select from public.activities where id = new.activity_id and team_id = new.team_id
  ) then
    raise exception 'Activity does not belong to team' using errcode = '42501';
  end if;
  if new.seq <> 0 then raise exception 'Start sequence must be zero'; end if;

  a := public.timer_step('read',null,new.team_id);
  if a.session_id = new.session_id then return null; end if;
  if a.session_id is not null then
    raise exception 'Session already running'
      using detail = json_build_object('team_id',a.team_id,'session_id',a.session_id)::text;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.session_id::text, 42));
  if exists (select from public.study_sessions where id = new.session_id) then
    raise exception 'Session ID already used';
  end if;
  new.occurred_at := clock_timestamp();
  return new;
end;
$$;

-- AFTER ensures ON CONFLICT DO NOTHING cannot create an orphan timer.
create function public.record_timer_start() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.active_sessions
    (user_id,team_id,session_id,subject,activity_id,started_at,state,state_since)
  values (new.user_id,new.team_id,new.session_id,new.subject,new.activity_id,
          new.occurred_at,'studying',new.occurred_at);
  -- Only start can replace presence across teams. Keep 0015's immutable UPDATE guard.
  delete from public.live_status where user_id = new.user_id;
  insert into public.live_status
    (user_id,team_id,state,activity_id,activity_name,state_since)
  values (new.user_id,new.team_id,'studying',new.activity_id,new.subject,new.occurred_at);
  return new;
end;
$$;
revoke all on function public.prepare_timer_start(), public.record_timer_start()
from public, anon, authenticated, service_role;
create trigger prepare_timer_start before insert on public.session_events
for each row when (new.event_type = 'start') execute function public.prepare_timer_start();
create trigger record_timer_start after insert on public.session_events
for each row when (new.event_type = 'start') execute function public.record_timer_start();

create function public.start_session(
  p_team_id uuid, p_subject text, p_activity_id uuid default null,
  p_session_id uuid default gen_random_uuid()
) returns public.active_sessions
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  a public.active_sessions;
begin
  if u is null or not public.is_team_member(p_team_id) then
    raise exception 'Team membership required' using errcode = '42501';
  end if;
  insert into public.session_events
    (session_id,user_id,team_id,event_type,subject,activity_id,seq)
  values (p_session_id,u,p_team_id,'start',trim(p_subject),p_activity_id,0);
  select * into strict a from public.active_sessions
  where user_id = u and session_id = p_session_id;
  return a;
end;
$$;

create function public.get_active_session() returns public.active_sessions
language sql volatile security definer set search_path = ''
as $$ select public.timer_step('read',null) $$;

create function public.heartbeat_session(p_session_id uuid) returns public.active_sessions
language plpgsql security definer set search_path = '' as $$
declare
  a public.active_sessions;
begin
  a := public.timer_step('read',null);
  if a.session_id is null then return null; end if;
  if a.session_id = p_session_id then
    update public.live_status set updated_at = clock_timestamp()
    where user_id = a.user_id and team_id = a.team_id;
  end if;
  return a;
end;
$$;
revoke execute on function public.heartbeat_session(uuid) from public, anon, service_role;
grant execute on function public.heartbeat_session(uuid) to authenticated;

create function public.take_break(p_session_id uuid) returns public.active_sessions
language sql volatile security definer set search_path = ''
as $$ select public.timer_step('break',p_session_id) $$;

create function public.resume_session(p_session_id uuid) returns public.active_sessions
language sql volatile security definer set search_path = ''
as $$ select public.timer_step('resume',p_session_id) $$;

create function public.stop_session(p_session_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  perform public.timer_step('stop',p_session_id);
  return p_session_id;
end;
$$;

revoke execute on function public.start_session(uuid,text,uuid,uuid),
  public.get_active_session(), public.take_break(uuid), public.resume_session(uuid),
  public.stop_session(uuid) from public, anon;
grant execute on function public.start_session(uuid,text,uuid,uuid),
  public.get_active_session(), public.take_break(uuid), public.resume_session(uuid),
  public.stop_session(uuid) to authenticated;

-- D14. Run before 0015's AFTER DELETE presence cleanup.
create function public.finish_member_timer() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  a public.active_sessions;
begin
  if not exists (select from public.profiles where id = old.user_id) then return old; end if;
  -- Leave, removal and soft delete already hold the parent team lock.
  perform 1 from public.teams where id = old.team_id for key share nowait;
  if not found then return old; end if;
  perform 1 from public.team_members
  where team_id = old.team_id and user_id = old.user_id for update;
  perform pg_advisory_xact_lock(hashtextextended(old.user_id::text, 41));
  select * into a from public.active_sessions
  where user_id = old.user_id and team_id = old.team_id for update;
  if found then perform public.finish_timer(a, clock_timestamp()); end if;
  return old;
end;
$$;
revoke execute on function public.finish_member_timer() from public, anon, authenticated, service_role;
create trigger team_members_before_delete_timer before delete on public.team_members
for each row execute function public.finish_member_timer();

create or replace function public.leave_team(p_team_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  if not public.is_team_member(p_team_id) then raise exception 'Not in this team'; end if;

  -- Serialize admin changes without blocking a concurrent stop's team FK check.
  perform 1 from public.teams where id = p_team_id and deleted_at is null for no key update;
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

commit;
