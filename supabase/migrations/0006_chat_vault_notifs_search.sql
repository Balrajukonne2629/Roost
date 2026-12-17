-- Migration 0006: Chat, Announcements, Vault + Storage, Notifications, Preferences, SQL Search

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) >= 1),
  reply_to_id uuid references public.chat_messages(id) on delete set null,
  is_pinned boolean not null default false,
  edited_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.chat_reactions (
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null,
  primary key (message_id, user_id, emoji)
);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 160),
  body text not null,
  is_pinned boolean not null default false,
  due_date timestamptz,
  created_at timestamptz not null default now()
);

create table public.vault_items (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  uploader_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('note', 'file', 'link')),
  title text not null check (char_length(trim(title)) between 1 and 160),
  url text,
  storage_path text,
  folder text not null default 'General',
  tags text[] not null default '{}',
  is_pinned boolean not null default false,
  is_favorite boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  team_id uuid references public.teams(id) on delete cascade,
  type text not null,
  title text not null,
  body text not null default '',
  target_path text not null default '/',
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.notification_preferences (
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  enabled boolean not null default true,
  primary key (user_id, type)
);

-- Storage bucket for Vault ({team_id}/{user_id}/...)
insert into storage.buckets (id, name, public)
values ('roost-vault', 'roost-vault', false)
on conflict (id) do nothing;

alter table public.chat_messages enable row level security;
alter table public.chat_reactions enable row level security;
alter table public.announcements enable row level security;
alter table public.vault_items enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;

create policy "chat_select_team" on public.chat_messages for select using (public.is_team_member(team_id));
create policy "chat_insert_team" on public.chat_messages for insert with check (public.is_team_member(team_id) and user_id = auth.uid());
create policy "chat_update_author_or_admin" on public.chat_messages for update
  using (public.is_team_member(team_id) and (user_id = auth.uid() or public.is_team_admin(team_id)));
create policy "chat_delete_author" on public.chat_messages for delete using (user_id = auth.uid());

create policy "chat_reactions_team" on public.chat_reactions for all
  using (exists (select 1 from public.chat_messages m where m.id = message_id and public.is_team_member(m.team_id)))
  with check (user_id = auth.uid() and exists (select 1 from public.chat_messages m where m.id = message_id and public.is_team_member(m.team_id)));

create policy "announcements_select_team" on public.announcements for select using (public.is_team_member(team_id));
create policy "announcements_insert_team" on public.announcements for insert with check (public.is_team_member(team_id) and author_id = auth.uid());
create policy "announcements_update_author_or_admin" on public.announcements for update using (author_id = auth.uid() or public.is_team_admin(team_id));
create policy "announcements_delete_author_or_admin" on public.announcements for delete using (author_id = auth.uid() or public.is_team_admin(team_id));

create policy "vault_select_team" on public.vault_items for select using (public.is_team_member(team_id));
create policy "vault_insert_team" on public.vault_items for insert with check (public.is_team_member(team_id) and uploader_id = auth.uid());
create policy "vault_update_author_or_admin" on public.vault_items for update using (uploader_id = auth.uid() or public.is_team_admin(team_id));
create policy "vault_delete_author_or_admin" on public.vault_items for delete using (uploader_id = auth.uid() or public.is_team_admin(team_id));

create policy "notifications_own" on public.notifications for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "notification_prefs_own" on public.notification_preferences for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Storage RLS for roost-vault ({team_id}/{user_id}/...)
create policy "vault_storage_select_team" on storage.objects for select
  using (bucket_id = 'roost-vault' and public.is_team_member((storage.foldername(name))[1]::uuid));

create policy "vault_storage_insert_own" on storage.objects for insert
  with check (
    bucket_id = 'roost-vault'
    and public.is_team_member((storage.foldername(name))[1]::uuid)
    and (storage.foldername(name))[2] = auth.uid()::text
  );

create policy "vault_storage_delete_own_or_admin" on storage.objects for delete
  using (
    bucket_id = 'roost-vault'
    and (
      (storage.foldername(name))[2] = auth.uid()::text
      or public.is_team_admin((storage.foldername(name))[1]::uuid)
    )
  );

-- SQL-ranked multi-word team search (R-SEARCH-01..05)
create or replace function public.search_team_items(p_team_id uuid, p_query text)
returns table (
  entity_type text,
  entity_id uuid,
  title text,
  subtitle text,
  target_path text,
  rank real
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_words text[];
  v_tsq tsquery;
begin
  if not public.is_team_member(p_team_id) then
    raise exception 'Access denied';
  end if;

  v_words := array_remove(regexp_split_to_array(trim(coalesce(p_query, '')), '\s+'), '');
  if coalesce(array_length(v_words, 1), 0) = 0 then
    return;
  end if;
  v_tsq := plainto_tsquery('simple', array_to_string(v_words, ' '));

  return query
  with candidates as (
    select 'task'::text as entity_type, t.id as entity_id, t.title, t.status as subtitle, '/tasks'::text as target_path,
           (t.title || ' ' || t.notes || ' ' || t.status) as doc
    from public.tasks t
    where t.team_id = p_team_id
      and ((t.scope = 'personal' and t.creator_id = auth.uid()) or t.scope = 'team')
    union all
    select 'event', e.id, e.title, e.event_type, '/calendar', (e.title || ' ' || coalesce(e.location, '') || ' ' || e.event_type)
    from public.calendar_events e
    where e.team_id = p_team_id
      and ((e.visibility = 'personal' and e.creator_id = auth.uid()) or e.visibility = 'team')
    union all
    select 'session', s.id, s.subject, round(s.focus_seconds / 60.0)::text || 'm', '/sessions', s.subject
    from public.study_sessions s
    where s.team_id = p_team_id and s.user_id = auth.uid()
    union all
    select 'vault', v.id, v.title, v.folder, '/chat', (v.title || ' ' || v.folder || ' ' || array_to_string(v.tags, ' '))
    from public.vault_items v
    where v.team_id = p_team_id
    union all
    select 'announcement', a.id, a.title, 'Announcement', '/chat', (a.title || ' ' || a.body)
    from public.announcements a
    where a.team_id = p_team_id
    union all
    select 'chat', c.id, left(c.body, 80), 'Chat', '/chat', c.body
    from public.chat_messages c
    where c.team_id = p_team_id
    union all
    select 'member', p.id, coalesce(nullif(p.full_name, ''), p.email), p.department, '/team', (p.full_name || ' ' || p.email || ' ' || p.department)
    from public.team_members tm
    join public.profiles p on p.id = tm.user_id
    where tm.team_id = p_team_id
  )
  select
    c.entity_type,
    c.entity_id,
    c.title,
    c.subtitle,
    c.target_path,
    ts_rank(to_tsvector('simple', c.doc), v_tsq) as rank
  from candidates c
  where to_tsvector('simple', c.doc) @@ v_tsq
     or (select bool_and(c.doc ilike '%' || w || '%') from unnest(v_words) w)
  order by rank desc, c.title asc
  limit 25;
end;
$$;
