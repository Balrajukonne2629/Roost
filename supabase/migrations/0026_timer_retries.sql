begin;

-- Only departure stops store the exact closed-break total for delayed widget sync.
alter table public.session_events add column departure_breaks interval;

drop function public.finish_timer(public.active_sessions,timestamptz);
create function public.finish_timer(a public.active_sessions, t timestamptz, departing boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  b interval := a.breaks;
  f integer;
begin
  if a.state = 'studying' and t >= a.started_at + b + interval '6 hours' then
    insert into public.notifications(user_id,team_id,type,title,body,target_path)
    values (a.user_id,null,'timer_capped','Study session saved',
            'Your session reached six hours of focus time.','/timer');
  end if;
  if a.state = 'break' then
    t := least(t, a.state_since + interval '2 hours');
    b := b + (t - a.state_since);
  else
    t := least(t, a.started_at + b + interval '6 hours');
  end if;
  f := greatest(1, least(21600, floor(extract(epoch from (t - a.started_at - b)))::int));
  insert into public.session_events
    (session_id,user_id,team_id,event_type,subject,activity_id,occurred_at,seq,departure_breaks)
  values (a.session_id,a.user_id,a.team_id,'stop',a.subject,a.activity_id,t,a.seq+1,
          case when departing then a.breaks end);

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
revoke all on function public.finish_timer(public.active_sessions,timestamptz,boolean)
from public, anon, authenticated, service_role;

create or replace function public.finish_member_timer() returns trigger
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
  if found then perform public.finish_timer(a, clock_timestamp(), true); end if;
  return old;
end;
$$;

drop function public.timer_step(text,uuid,uuid);
create function public.timer_step(op text, sid uuid, start_team uuid default null,
  expected_seq integer default null, offline_at timestamptz default null)
returns public.active_sessions
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  a public.active_sessions;
  t timestamptz;
  ids uuid[];
  stopped public.session_events;
  previous public.session_events;
  elapsed_breaks interval;
  deadline timestamptz;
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
  if op = 'stop' then
    select * into stopped from public.session_events
    where user_id = u and session_id = sid and event_type = 'stop';
    if found then
      -- Only a departure can be corrected. The original deadline still applies.
      if offline_at is null or stopped.departure_breaks is null then return null; end if;
      select * into strict previous from public.session_events
      where session_id = sid and user_id = u and team_id = stopped.team_id and seq = stopped.seq - 1;
      select occurred_at into strict t from public.session_events
      where session_id = sid and user_id = u and team_id = stopped.team_id and seq = 0;
      elapsed_breaks := stopped.departure_breaks;
      deadline := case when previous.event_type = 'break'
        then previous.occurred_at + interval '2 hours'
        else t + elapsed_breaks + interval '6 hours' end;
      if offline_at < previous.occurred_at or offline_at > clock_timestamp() or offline_at > deadline then
        raise exception 'Invalid offline stop time' using errcode = '22023';
      end if;
      if offline_at >= stopped.occurred_at then return null; end if;
      if previous.event_type = 'break' then
        elapsed_breaks := elapsed_breaks + (offline_at - previous.occurred_at);
      end if;
      update public.study_sessions
      set ended_at = greatest(offline_at, t + interval '1 microsecond'),
          focus_seconds = greatest(1, floor(extract(epoch from (offline_at - t - elapsed_breaks)))::int),
          break_seconds = floor(extract(epoch from elapsed_breaks))::int
      where id = sid and user_id = u and team_id = stopped.team_id
        and started_at = t and ended_at = stopped.occurred_at;
      if found then
        update public.session_events set occurred_at = offline_at where id = stopped.id;
      end if;
      return null;
    end if;
  end if;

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
  deadline := case when a.state = 'break' then a.state_since + interval '2 hours'
                   else a.started_at + a.breaks + interval '6 hours' end;
  if offline_at is not null then
    if offline_at < a.state_since or offline_at > clock_timestamp() or offline_at > deadline then
      raise exception 'Invalid offline stop time' using errcode = '22023';
    end if;
    t := offline_at;
  end if;
  if op = 'stop' or t >= deadline then
    perform public.finish_timer(a,t);
    return null;
  end if;
  if op = 'read' then
    if start_team is not null and start_team <> a.team_id then
      raise exception 'Session already running'
        using detail = json_build_object('team_id',a.team_id,'session_id',a.session_id)::text;
    end if;
    return a;
  end if;
  if expected_seq is distinct from a.seq then
    raise exception 'Stale timer transition' using errcode = '22023';
  end if;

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
revoke all on function public.timer_step(text,uuid,uuid,integer,timestamptz) from public, anon, authenticated, service_role;

-- Supply the sequence observed before the transition, including on retries.
drop function public.take_break(uuid), public.resume_session(uuid);
create function public.take_break(p_session_id uuid, p_expected_seq integer)
returns public.active_sessions language sql volatile security definer set search_path = ''
as $$ select public.timer_step('break',p_session_id,null,p_expected_seq) $$;

create function public.resume_session(p_session_id uuid, p_expected_seq integer)
returns public.active_sessions language sql volatile security definer set search_path = ''
as $$ select public.timer_step('resume',p_session_id,null,p_expected_seq) $$;

create function public.stop_session(p_session_id uuid, p_offline_at timestamptz)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if p_offline_at is null then
    raise exception 'Offline stop time required' using errcode = '22023';
  end if;
  perform public.timer_step('stop',p_session_id,null,null,p_offline_at);
  return p_session_id;
end;
$$;

revoke execute on function public.take_break(uuid,integer), public.resume_session(uuid,integer),
  public.stop_session(uuid,timestamptz) from public, anon, service_role;
grant execute on function public.take_break(uuid,integer), public.resume_session(uuid,integer),
  public.stop_session(uuid,timestamptz) to authenticated;

commit;
