begin;

-- Retain all existing row policies and RPC-only timer writes.
grant select on public.session_events to authenticated;
grant select (id, team_id) on public.email_logs to authenticated;
grant update (target_hours), delete on public.goals to authenticated;
grant delete on public.announcements, public.chat_messages, public.projects,
  public.live_status to authenticated;
grant insert (status), update (title) on public.tasks to authenticated;
grant update (body), delete on public.task_comments to authenticated;
grant insert (tags) on public.vault_items to authenticated;
grant update (title, starts_at, ends_at, location, reminder_minutes,
  recurrence_rule, event_type) on public.calendar_events to authenticated;

-- Trusted delivery only. Clients retain read_at updates only.
grant insert (user_id, team_id, type, title, body, target_path), select (id)
  on public.notifications to service_role;

notify pgrst, 'reload schema';
commit;
