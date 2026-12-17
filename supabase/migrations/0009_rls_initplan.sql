-- Migration 0009: Wrap auth.uid() in (select auth.uid()) initPlan & replace invites profiles subquery with (select lower(auth.jwt() ->> 'email'))

-- public.activities
drop policy "activities_insert_team" on public.activities;
create policy "activities_insert_team" on public.activities for insert to public
  with check ((is_team_member(team_id) AND ((select auth.uid()) = user_id)));

-- public.announcements
drop policy "announcements_delete_author_or_admin" on public.announcements;
create policy "announcements_delete_author_or_admin" on public.announcements for delete to public
  using (((author_id = (select auth.uid())) OR is_team_admin(team_id)));
drop policy "announcements_insert_team" on public.announcements;
create policy "announcements_insert_team" on public.announcements for insert to public
  with check ((is_team_member(team_id) AND (author_id = (select auth.uid()))));
drop policy "announcements_update_author_or_admin" on public.announcements;
create policy "announcements_update_author_or_admin" on public.announcements for update to public
  using (((author_id = (select auth.uid())) OR is_team_admin(team_id)));

-- public.calendar_events
drop policy "calendar_delete_owner_or_admin" on public.calendar_events;
create policy "calendar_delete_owner_or_admin" on public.calendar_events for delete to public
  using ((((visibility = 'personal'::text) AND (creator_id = (select auth.uid()))) OR ((visibility = 'team'::text) AND ((creator_id = (select auth.uid())) OR is_team_admin(team_id)))));
drop policy "calendar_insert_team" on public.calendar_events;
create policy "calendar_insert_team" on public.calendar_events for insert to public
  with check (((creator_id = (select auth.uid())) AND is_team_member(team_id)));
drop policy "calendar_select_visibility" on public.calendar_events;
create policy "calendar_select_visibility" on public.calendar_events for select to public
  using ((((visibility = 'personal'::text) AND (creator_id = (select auth.uid()))) OR ((visibility = 'team'::text) AND is_team_member(team_id))));
drop policy "calendar_update_owner_or_admin" on public.calendar_events;
create policy "calendar_update_owner_or_admin" on public.calendar_events for update to public
  using ((((visibility = 'personal'::text) AND (creator_id = (select auth.uid()))) OR ((visibility = 'team'::text) AND ((creator_id = (select auth.uid())) OR is_team_admin(team_id)))));

-- public.chat_messages
drop policy "chat_delete_author" on public.chat_messages;
create policy "chat_delete_author" on public.chat_messages for delete to public
  using ((user_id = (select auth.uid())));
drop policy "chat_insert_team" on public.chat_messages;
create policy "chat_insert_team" on public.chat_messages for insert to public
  with check ((is_team_member(team_id) AND (user_id = (select auth.uid()))));
drop policy "chat_update_author_or_admin" on public.chat_messages;
create policy "chat_update_author_or_admin" on public.chat_messages for update to public
  using ((is_team_member(team_id) AND ((user_id = (select auth.uid())) OR is_team_admin(team_id))));

-- public.chat_reactions
drop policy "chat_reactions_team" on public.chat_reactions;
create policy "chat_reactions_team" on public.chat_reactions for all to public
  using ((EXISTS ( SELECT 1
   FROM chat_messages m
  WHERE ((m.id = chat_reactions.message_id) AND is_team_member(m.team_id)))))
  with check (((user_id = (select auth.uid())) AND (EXISTS ( SELECT 1
   FROM chat_messages m
  WHERE ((m.id = chat_reactions.message_id) AND is_team_member(m.team_id))))));

-- public.email_logs
drop policy "email_logs_select_admin_or_self" on public.email_logs;
create policy "email_logs_select_admin_or_self" on public.email_logs for select to public
  using (((user_id = (select auth.uid())) OR ((team_id IS NOT NULL) AND is_team_admin(team_id))));

-- public.goals
drop policy "goals_all_owner" on public.goals;
create policy "goals_all_owner" on public.goals for all to public
  using (((select auth.uid()) = user_id))
  with check ((((select auth.uid()) = user_id) AND is_team_member(team_id)));

-- public.invites
drop policy "invites_decline_invitee" on public.invites;
create policy "invites_decline_invitee" on public.invites for update to public
  using (((status = 'pending'::text) AND (lower(email) = (select lower(auth.jwt() ->> 'email')))))
  with check ((status = 'declined'::text));
drop policy "invites_insert_admin" on public.invites;
create policy "invites_insert_admin" on public.invites for insert to public
  with check ((is_team_admin(team_id) AND (invited_by = (select auth.uid()))));
drop policy "invites_select_admin_or_invitee" on public.invites;
create policy "invites_select_admin_or_invitee" on public.invites for select to public
  using ((is_team_admin(team_id) OR (lower(email) = (select lower(auth.jwt() ->> 'email')))));

-- public.join_requests
drop policy "join_requests_cancel_own" on public.join_requests;
create policy "join_requests_cancel_own" on public.join_requests for update to public
  using ((((select auth.uid()) = user_id) AND (status = 'pending'::text)))
  with check ((((select auth.uid()) = user_id) AND (status = 'cancelled'::text)));
drop policy "join_requests_select_own_or_admin" on public.join_requests;
create policy "join_requests_select_own_or_admin" on public.join_requests for select to public
  using ((((select auth.uid()) = user_id) OR is_team_admin(team_id)));

-- public.notification_preferences
drop policy "notification_prefs_own" on public.notification_preferences;
create policy "notification_prefs_own" on public.notification_preferences for all to public
  using ((user_id = (select auth.uid())))
  with check ((user_id = (select auth.uid())));

-- public.notifications
drop policy "notifications_own" on public.notifications;
create policy "notifications_own" on public.notifications for all to public
  using ((user_id = (select auth.uid())))
  with check ((user_id = (select auth.uid())));

-- public.profiles
drop policy "profiles_insert_self" on public.profiles;
create policy "profiles_insert_self" on public.profiles for insert to public
  with check (((select auth.uid()) = id));
drop policy "profiles_select_self_or_teammate" on public.profiles;
create policy "profiles_select_self_or_teammate" on public.profiles for select to public
  using ((((select auth.uid()) = id) OR shares_team_with(id)));
drop policy "profiles_update_self" on public.profiles;
create policy "profiles_update_self" on public.profiles for update to public
  using (((select auth.uid()) = id))
  with check (((select auth.uid()) = id));

-- public.projects
drop policy "projects_delete_owner_or_admin" on public.projects;
create policy "projects_delete_owner_or_admin" on public.projects for delete to public
  using (((created_by = (select auth.uid())) OR is_team_admin(team_id)));
drop policy "projects_insert_team" on public.projects;
create policy "projects_insert_team" on public.projects for insert to public
  with check ((is_team_member(team_id) AND (created_by = (select auth.uid()))));

-- public.session_events
drop policy "session_events_insert_owner" on public.session_events;
create policy "session_events_insert_owner" on public.session_events for insert to public
  with check ((((select auth.uid()) = user_id) AND is_team_member(team_id)));
drop policy "session_events_select_team_or_owner" on public.session_events;
create policy "session_events_select_team_or_owner" on public.session_events for select to public
  using ((((select auth.uid()) = user_id) OR is_team_member(team_id)));

-- public.study_sessions
drop policy "study_sessions_delete_owner" on public.study_sessions;
create policy "study_sessions_delete_owner" on public.study_sessions for delete to public
  using (((select auth.uid()) = user_id));
drop policy "study_sessions_insert_owner" on public.study_sessions;
create policy "study_sessions_insert_owner" on public.study_sessions for insert to public
  with check ((((select auth.uid()) = user_id) AND is_team_member(team_id)));
drop policy "study_sessions_select_owner" on public.study_sessions;
create policy "study_sessions_select_owner" on public.study_sessions for select to public
  using (((select auth.uid()) = user_id));
drop policy "study_sessions_update_owner" on public.study_sessions;
create policy "study_sessions_update_owner" on public.study_sessions for update to public
  using (((select auth.uid()) = user_id))
  with check (((select auth.uid()) = user_id));

-- public.task_comments
drop policy "task_comments_team" on public.task_comments;
create policy "task_comments_team" on public.task_comments for all to public
  using (is_team_member(team_id))
  with check ((is_team_member(team_id) AND (user_id = (select auth.uid()))));

-- public.tasks
drop policy "tasks_delete_owner_or_admin" on public.tasks;
create policy "tasks_delete_owner_or_admin" on public.tasks for delete to public
  using ((((scope = 'personal'::text) AND (creator_id = (select auth.uid()))) OR ((scope = 'team'::text) AND ((creator_id = (select auth.uid())) OR is_team_admin(team_id)))));
drop policy "tasks_insert_team" on public.tasks;
create policy "tasks_insert_team" on public.tasks for insert to public
  with check (((creator_id = (select auth.uid())) AND is_team_member(team_id)));
drop policy "tasks_select_scope" on public.tasks;
create policy "tasks_select_scope" on public.tasks for select to public
  using ((((scope = 'personal'::text) AND (creator_id = (select auth.uid()))) OR ((scope = 'team'::text) AND is_team_member(team_id))));
drop policy "tasks_update_owner_admin_or_assignee" on public.tasks;
create policy "tasks_update_owner_admin_or_assignee" on public.tasks for update to public
  using ((((scope = 'personal'::text) AND (creator_id = (select auth.uid()))) OR ((scope = 'team'::text) AND is_team_member(team_id) AND ((creator_id = (select auth.uid())) OR is_team_admin(team_id) OR (EXISTS ( SELECT 1
   FROM task_assignees ta
  WHERE ((ta.task_id = tasks.id) AND (ta.user_id = (select auth.uid())))))))));

-- public.team_goals
drop policy "team_goals_insert_admin" on public.team_goals;
create policy "team_goals_insert_admin" on public.team_goals for insert to public
  with check ((is_team_admin(team_id) AND (updated_by = (select auth.uid()))));
drop policy "team_goals_update_admin" on public.team_goals;
create policy "team_goals_update_admin" on public.team_goals for update to public
  using (is_team_admin(team_id))
  with check ((is_team_admin(team_id) AND (updated_by = (select auth.uid()))));

-- public.vault_items
drop policy "vault_delete_author_or_admin" on public.vault_items;
create policy "vault_delete_author_or_admin" on public.vault_items for delete to public
  using (((uploader_id = (select auth.uid())) OR is_team_admin(team_id)));
drop policy "vault_insert_team" on public.vault_items;
create policy "vault_insert_team" on public.vault_items for insert to public
  with check ((is_team_member(team_id) AND (uploader_id = (select auth.uid()))));
drop policy "vault_update_author_or_admin" on public.vault_items;
create policy "vault_update_author_or_admin" on public.vault_items for update to public
  using (((uploader_id = (select auth.uid())) OR is_team_admin(team_id)));

-- storage.objects
drop policy "vault_storage_delete_own_or_admin" on storage.objects;
create policy "vault_storage_delete_own_or_admin" on storage.objects for delete to public
  using (((bucket_id = 'roost-vault'::text) AND (((storage.foldername(name))[2] = ((select auth.uid()))::text) OR is_team_admin(((storage.foldername(name))[1])::uuid))));
drop policy "vault_storage_insert_own" on storage.objects;
create policy "vault_storage_insert_own" on storage.objects for insert to public
  with check (((bucket_id = 'roost-vault'::text) AND is_team_member(((storage.foldername(name))[1])::uuid) AND ((storage.foldername(name))[2] = ((select auth.uid()))::text)));
