begin;

alter policy "announcements_delete_author_or_admin" on public.announcements
  to authenticated
  using (
    (author_id = (select auth.uid()) and public.is_team_member(team_id))
    or public.is_team_admin(team_id)
  );

alter policy "chat_delete_author" on public.chat_messages
  to authenticated
  using (user_id = (select auth.uid()) and public.is_team_member(team_id));

alter policy "live_status_delete_own" on public.live_status
  to authenticated
  using (user_id = (select auth.uid()) and public.is_team_member(team_id));

alter policy "projects_delete_owner_or_admin" on public.projects
  to authenticated
  using (
    (created_by = (select auth.uid()) and public.is_team_member(team_id))
    or public.is_team_admin(team_id)
  );

alter policy "tasks_delete_owner_or_admin" on public.tasks
  to authenticated
  using (
    (scope = 'personal' and creator_id = (select auth.uid()))
    or (
      scope = 'team'
      and (
        (creator_id = (select auth.uid()) and public.is_team_member(team_id))
        or public.is_team_admin(team_id)
      )
    )
  );

alter policy "vault_delete_author_or_admin" on public.vault_items
  to authenticated
  using (
    (uploader_id = (select auth.uid()) and public.is_team_member(team_id))
    or public.is_team_admin(team_id)
  );

commit;
