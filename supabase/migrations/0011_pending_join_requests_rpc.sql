-- Migration 0011: Admin-only RPC to view pending join requester display_name without exposing email/profile RLS

create or replace function public.get_pending_join_requests(p_team_id uuid)
returns table (
  id uuid,
  user_id uuid,
  display_name text,
  avatar_path text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not public.is_team_admin(p_team_id) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  return query
  select
    jr.id,
    jr.user_id,
    coalesce(nullif(btrim(p.full_name), ''), split_part(p.email, '@', 1), 'Applicant') as display_name,
    p.avatar_path,
    jr.created_at
  from public.join_requests jr
  join public.profiles p on p.id = jr.user_id
  where jr.team_id = p_team_id
    and jr.status = 'pending'
  order by jr.created_at asc;
end;
$$;

revoke all on function public.get_pending_join_requests(uuid) from public;
grant execute on function public.get_pending_join_requests(uuid) to authenticated;
