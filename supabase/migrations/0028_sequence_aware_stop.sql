begin;

create function public.stop_session(
  p_session_id uuid,
  p_expected_seq integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.active_sessions;
begin
  a := public.timer_step('read', null);

  if a.session_id = p_session_id
     and a.seq is distinct from p_expected_seq then
    raise exception 'Stale timer transition'
      using errcode = '22023';
  end if;

  return public.stop_session(p_session_id);
end;
$$;

revoke execute on function
  public.stop_session(uuid, integer)
  from public, anon, service_role;

grant execute on function
  public.stop_session(uuid, integer)
  to authenticated;

commit;
