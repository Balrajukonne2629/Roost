begin;

-- RLS still determines which rows are accessible.
grant select on
  public.profiles, public.teams, public.team_members, public.join_requests,
  public.invites, public.activities, public.study_sessions, public.goals,
  public.team_goals, public.active_sessions, public.live_status,
  public.projects, public.tasks, public.task_assignees, public.task_comments,
  public.calendar_events, public.chat_messages, public.announcements,
  public.vault_items, public.notifications, public.notification_preferences
to authenticated;

grant update (full_name, department, semester, about, avatar_url, avatar_path,
  timezone, daily_study_goal_hours) on public.profiles to authenticated;
grant update (name) on public.teams to authenticated;
grant update (status) on public.join_requests to authenticated;
grant execute on function public.request_to_join_team(text) to authenticated;
grant insert (team_id, email, invited_by), update (status)
  on public.invites to authenticated;

-- Manual entries only use study_sessions. Timer events stay RPC-only.
grant insert (team_id, user_id, name, normalized_key), update (name, normalized_key)
  on public.activities to authenticated;
grant insert (id, user_id, team_id, activity_id, subject, started_at, ended_at,
    focus_seconds, break_seconds, break_count, notes),
  update (subject, started_at, ended_at, focus_seconds, notes, edited_at), delete
  on public.study_sessions to authenticated;
grant insert (user_id, team_id, kind, activity_id, target_hours, starts_on, ends_on),
  update (archived_at) on public.goals to authenticated;
grant insert (team_id, weekly_target_hours, updated_by),
  update (team_id, weekly_target_hours, updated_by) on public.team_goals to authenticated;

grant insert (team_id, created_by, name), update (name) on public.projects to authenticated;
grant insert (team_id, creator_id, scope, title, priority, notes, due_date,
    project_id, parent_id, position), update (status, progress, position), delete
  on public.tasks to authenticated;
grant insert (task_id, user_id), delete on public.task_assignees to authenticated;
grant insert (task_id, team_id, user_id, body) on public.task_comments to authenticated;
grant insert (team_id, creator_id, visibility, title, event_type, starts_at, ends_at,
    location, reminder_minutes, recurrence_rule), update (recurrence_exceptions), delete
  on public.calendar_events to authenticated;
grant insert (team_id, user_id, body), update (is_pinned) on public.chat_messages to authenticated;
grant insert (team_id, author_id, title, body) on public.announcements to authenticated;
grant insert (team_id, uploader_id, kind, title, url, storage_path, folder), delete
  on public.vault_items to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant insert (user_id, type, enabled), update (user_id, type, enabled)
  on public.notification_preferences to authenticated;

-- send-email reads these columns, including filter columns.
grant select (id, team_id, email, status, expires_at, invited_by) on public.invites to service_role;
grant select (id, name, deleted_at) on public.teams to service_role;
grant select (id, full_name, email) on public.profiles to service_role;
grant select (team_id, user_id, role) on public.team_members to service_role;
grant select (scope, key, day, count) on public.mail_quota to service_role;
grant select (id, team_id, template, status, recipient_email, created_at),
  insert (team_id, user_id, recipient_email, template, subject, status, error),
  update (status, error) on public.email_logs to service_role;

commit;
