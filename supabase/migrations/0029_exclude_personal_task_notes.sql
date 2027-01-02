begin;

create or replace function public.search_team_items(
  p_team_id uuid,
  p_query text
)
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

  v_words := array_remove(
    regexp_split_to_array(trim(coalesce(p_query, '')), '\s+'),
    ''
  );

  if coalesce(array_length(v_words, 1), 0) = 0 then
    return;
  end if;

  v_tsq := plainto_tsquery(
    'simple',
    array_to_string(v_words, ' ')
  );

  return query
  with candidates as (
    select
      'task'::text as entity_type,
      t.id as entity_id,
      t.title,
      t.status as subtitle,
      '/tasks'::text as target_path,
      (
        t.title || ' ' ||
        case
          when t.scope = 'team' then t.notes
          else ''
        end ||
        ' ' || t.status
      ) as doc
    from public.tasks t
    where t.team_id = p_team_id
      and (
        (t.scope = 'personal' and t.creator_id = auth.uid())
        or t.scope = 'team'
      )

    union all

    select
      'event', e.id, e.title, e.event_type, '/calendar',
      (e.title || ' ' || coalesce(e.location, '') || ' ' || e.event_type)
    from public.calendar_events e
    where e.team_id = p_team_id
      and (
        (e.visibility = 'personal' and e.creator_id = auth.uid())
        or e.visibility = 'team'
      )

    union all

    select
      'session', s.id, s.subject,
      round(s.focus_seconds / 60.0)::text || 'm',
      '/sessions', s.subject
    from public.study_sessions s
    where s.team_id = p_team_id and s.user_id = auth.uid()

    union all

    select
      'vault', v.id, v.title, v.folder, '/chat',
      (v.title || ' ' || v.folder || ' ' || array_to_string(v.tags, ' '))
    from public.vault_items v
    where v.team_id = p_team_id

    union all

    select
      'announcement', a.id, a.title, 'Announcement',
      '/chat', (a.title || ' ' || a.body)
    from public.announcements a
    where a.team_id = p_team_id

    union all

    select
      'chat', c.id, left(c.body, 80),
      'Chat', '/chat', c.body
    from public.chat_messages c
    where c.team_id = p_team_id

    union all

    select
      'member', p.id,
      coalesce(nullif(p.full_name, ''), p.email),
      p.department, '/team',
      (p.full_name || ' ' || p.email || ' ' || p.department)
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

drop index public.tasks_search_tsv_idx;

create index tasks_search_tsv_idx
  on public.tasks using gin (
    to_tsvector(
      'simple',
      title || ' ' ||
      case
        when scope = 'team' then notes
        else ''
      end ||
      ' ' || status
    )
  );

commit;
