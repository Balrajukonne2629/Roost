-- Migration 0008: Scale btree/GIN indexes & Storage bucket limits + avatars RLS

-- 1. Team/user composite btree indexes
create index if not exists tasks_team_pos_created_idx
  on public.tasks (team_id, position, created_at desc);

create index if not exists chat_messages_team_created_idx
  on public.chat_messages (team_id, created_at desc);

create index if not exists calendar_events_team_starts_idx
  on public.calendar_events (team_id, starts_at);

create index if not exists vault_items_team_created_idx
  on public.vault_items (team_id, created_at desc);

create index if not exists announcements_team_created_idx
  on public.announcements (team_id, created_at desc);

create index if not exists notifications_user_created_idx
  on public.notifications (user_id, created_at desc);

create index if not exists study_sessions_team_ended_idx
  on public.study_sessions (team_id, ended_at desc);

create index if not exists goals_user_created_idx
  on public.goals (user_id, created_at desc);

create index if not exists projects_team_idx
  on public.projects (team_id);

create index if not exists task_comments_task_created_idx
  on public.task_comments (task_id, created_at);

create index if not exists task_assignees_user_task_idx
  on public.task_assignees (user_id, task_id);

create index if not exists invites_lower_email_idx
  on public.invites (lower(email));

create index if not exists join_requests_team_status_created_idx
  on public.join_requests (team_id, status, created_at);

-- 2. GIN tsvector indexes matching search_team_items ('simple' config)
create index if not exists tasks_search_tsv_idx
  on public.tasks using gin (to_tsvector('simple', title || ' ' || notes || ' ' || status));

create index if not exists chat_messages_search_tsv_idx
  on public.chat_messages using gin (to_tsvector('simple', body));

create index if not exists announcements_search_tsv_idx
  on public.announcements using gin (to_tsvector('simple', title || ' ' || body));

create index if not exists calendar_events_search_tsv_idx
  on public.calendar_events using gin (to_tsvector('simple', title || ' ' || coalesce(location, '') || ' ' || event_type));

-- 3. Storage bucket limits & avatars bucket
update storage.buckets
set
  file_size_limit = 10485760,
  allowed_mime_types = array[
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'text/plain',
    'text/markdown',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/zip'
  ]
where id = 'roost-vault';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  false,
  2097152,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- 4. Storage RLS for avatars ({user_id}/{filename})
create policy "avatars_storage_select_own_or_teammate"
  on storage.objects for select
  using (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (
        (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        and public.shares_team_with(((storage.foldername(name))[1])::uuid)
      )
    )
  );

create policy "avatars_storage_insert_own"
  on storage.objects for insert
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "avatars_storage_update_own"
  on storage.objects for update
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "avatars_storage_delete_own"
  on storage.objects for delete
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
