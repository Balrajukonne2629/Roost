-- Migration 0021: every event in a session must belong to the same
-- user and team as the session's first (start, seq 0) event.

create or replace function public.session_owned_by(
  p_session_id uuid,
  p_user_id uuid,
  p_team_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.session_events origin
    where origin.session_id = p_session_id
      and origin.user_id = p_user_id
      and origin.team_id = p_team_id
      and origin.event_type = 'start'
      and origin.seq = 0
  );
$$;

revoke execute on function public.session_owned_by(uuid, uuid, uuid)
  from public, anon;
grant execute on function public.session_owned_by(uuid, uuid, uuid)
  to authenticated;

alter policy "session_events_insert_owner"
on public.session_events
with check (
  user_id = (select auth.uid())
  and public.is_team_member(team_id)
  and (
    (event_type = 'start' and seq = 0)
    or (
      event_type <> 'start'
      and seq > 0
      and public.session_owned_by(session_id, user_id, team_id)
    )
  )
);