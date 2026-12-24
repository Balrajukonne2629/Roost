begin;

create function public.stop_session(
  p_session_id uuid,
  p_expected_seq integer,
  p_offline_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.session_events;
  u uuid := auth.uid();
begin
  if u is null then
    raise exception 'Not authenticated'
      using errcode = '42501';
  end if;

  if p_session_id is null
     or p_expected_seq is null
     or p_expected_seq < 0
     or p_offline_at is null
     or not isfinite(p_offline_at) then
    raise exception 'Invalid offline stop'
      using errcode = '22023';
  end if;

  -- Reuse the existing timer locks, timestamp validation,
  -- deadline enforcement and departure correction.
  perform public.timer_step(
    'stop',
    p_session_id,
    null,
    null,
    p_offline_at
  );

  -- Validate the resulting event inside this transaction.
  -- Any exception rolls back all preceding changes.
  select *
  into s
  from public.session_events
  where user_id = u
    and session_id = p_session_id
    and event_type = 'stop'
  for update;

  if not found then
    raise exception 'Stop event not confirmed'
      using errcode = '22023';
  end if;

  if s.seq - 1 is distinct from p_expected_seq then
    raise exception 'Stale offline stop'
      using errcode = '22023';
  end if;

  if s.occurred_at is distinct from p_offline_at then
    raise exception 'Session already stopped at another time'
      using errcode = '22023';
  end if;

  -- Confirm the matching saved summary exists.
  -- Preserve the existing minimum-duration rule.
  perform 1
  from public.study_sessions
  where id = p_session_id
    and user_id = u
    and team_id = s.team_id
    and ended_at = greatest(
      p_offline_at,
      started_at + interval '1 microsecond'
    )
  for update;

  if not found then
    raise exception 'Saved session not confirmed'
      using errcode = '22023';
  end if;

  return p_session_id;
end;
$$;

revoke execute on function
  public.stop_session(uuid, integer, timestamptz)
  from public, anon, service_role;

grant execute on function
  public.stop_session(uuid, integer, timestamptz)
  to authenticated;

commit;
