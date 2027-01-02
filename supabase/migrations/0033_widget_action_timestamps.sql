begin;

-- Sample the database clock without reading or advancing a timer.
create function public.widget_clock_ms() returns bigint
language sql volatile security invoker set search_path = ''
as $$ select floor(extract(epoch from clock_timestamp()) * 1000)::bigint $$;

create function public.widget_transition(
  op text, sid uuid, expected integer, tapped timestamptz
) returns public.active_sessions
language plpgsql security definer set search_path = ''
as $$
declare
  a public.active_sessions;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if sid is null or expected is null or expected < 0 or tapped is null
     or not isfinite(tapped) or tapped > clock_timestamp() then
    raise exception 'Invalid widget transition' using errcode = '22023';
  end if;

  -- timer_step locks and checks ownership, state_since, server time and caps.
  -- At the exact cap it finishes before its sequence check. Verify the
  -- preceding event under the same locks, rolling back a stale finish.
  a := public.timer_step(op, sid, null, expected, tapped);
  if a.session_id is null and not exists (
    select 1 from public.session_events e
    join public.session_events s on s.session_id = e.session_id
      and s.user_id = e.user_id and s.team_id = e.team_id and s.seq = e.seq + 1
    where e.user_id = auth.uid() and e.session_id = sid and e.seq = expected
      and ((op = 'break' and e.event_type in ('start', 'resume'))
        or (op = 'resume' and e.event_type = 'break'))
      and s.event_type = 'stop' and s.occurred_at = tapped
  ) then
    raise exception 'Stale widget transition' using errcode = '22023';
  end if;
  return a;
end;
$$;

create function public.take_break(
  p_session_id uuid, p_expected_seq integer, p_offline_at timestamptz
) returns public.active_sessions
language sql volatile security definer set search_path = ''
as $$ select public.widget_transition('break', p_session_id, p_expected_seq, p_offline_at) $$;

create function public.resume_session(
  p_session_id uuid, p_expected_seq integer, p_offline_at timestamptz
) returns public.active_sessions
language sql volatile security definer set search_path = ''
as $$ select public.widget_transition('resume', p_session_id, p_expected_seq, p_offline_at) $$;

revoke all on function public.widget_transition(text,uuid,integer,timestamptz)
  from public, anon, authenticated, service_role;
revoke all on function public.widget_clock_ms(),
  public.take_break(uuid,integer,timestamptz), public.resume_session(uuid,integer,timestamptz)
  from public, anon, service_role;
grant execute on function public.widget_clock_ms(),
  public.take_break(uuid,integer,timestamptz), public.resume_session(uuid,integer,timestamptz)
  to authenticated;

notify pgrst, 'reload schema';
commit;
