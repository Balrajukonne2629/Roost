create or replace function public.request_to_join_team(
  p_identifier text
)
returns public.join_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_code text := upper(trim(p_identifier));
  v_team_id uuid;
  v_req public.join_requests;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if exists (
    select 1 from public.team_members
    where user_id = v_uid
  ) then
    raise exception 'Already in a team';
  end if;

  select id into v_team_id
  from public.teams
  where deleted_at is null
    and join_code = v_code;

  if v_team_id is null then
    raise exception 'Invalid join code';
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
$$;

REVOKE EXECUTE ON FUNCTION public.request_to_join_team(text) FROM PUBLIC, anon;
