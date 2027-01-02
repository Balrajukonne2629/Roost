-- Restrict notification creation to trusted backend operations.
-- Clients may read eligible notifications and update read_at only.

drop policy if exists "notifications_own"
  on public.notifications;

revoke insert, update, delete
  on public.notifications
  from public, anon, authenticated;

grant update (read_at)
  on public.notifications
  to authenticated;

create policy "notifications_select_recipient"
  on public.notifications
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    and (
      team_id is null
      or public.is_team_member(team_id)
    )
  );

create policy "notifications_update_read_status"
  on public.notifications
  for update
  to authenticated
  using (
    user_id = (select auth.uid())
    and (
      team_id is null
      or public.is_team_member(team_id)
    )
  )
  with check (
    user_id = (select auth.uid())
    and (
      team_id is null
      or public.is_team_member(team_id)
    )
  );
