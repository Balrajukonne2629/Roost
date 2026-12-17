-- Migration 0004: SQL-aggregated team analytics & activity feed (R-TEAMAN-01..05)
-- Runs on server via SECURITY DEFINER functions scoped strictly to is_team_member(p_team_id).
-- Never exposes private session notes or personal goals.

create or replace function public.get_team_analytics_summary(
  p_team_id uuid,
  p_tz text default 'UTC'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone p_tz)::date;
  v_week_start date := date_trunc('week', (now() at time zone p_tz))::date;
  v_month_start date := date_trunc('month', (now() at time zone p_tz))::date;
  v_result jsonb;
begin
  if not public.is_team_member(p_team_id) then
    raise exception 'Access denied';
  end if;

  with team_sess as (
    select
      s.user_id,
      p.full_name,
      s.subject,
      s.focus_seconds,
      (s.started_at at time zone p_tz)::date as local_day
    from public.study_sessions s
    join public.profiles p on p.id = s.user_id
    where s.team_id = p_team_id
      and s.started_at >= (v_today - interval '91 days')
  ),
  totals as (
    select
      coalesce(sum(focus_seconds) filter (where local_day = v_today), 0) as today_sec,
      coalesce(sum(focus_seconds) filter (where local_day >= v_week_start), 0) as week_sec,
      coalesce(sum(focus_seconds) filter (where local_day >= v_month_start), 0) as month_sec
    from team_sess
  ),
  top_subjects as (
    select subject, sum(focus_seconds)::bigint as total_sec
    from team_sess
    where local_day >= v_week_start
    group by subject
    order by total_sec desc
    limit 6
  ),
  member_contrib as (
    select user_id, max(full_name) as full_name, sum(focus_seconds)::bigint as week_sec
    from team_sess
    where local_day >= v_week_start
    group by user_id
    order by week_sec desc
  ),
  heatmap as (
    select local_day::text as day, sum(focus_seconds)::bigint as total_sec
    from team_sess
    where local_day >= (v_today - 90)
    group by local_day
    order by local_day
  ),
  active_days as (
    select distinct local_day
    from team_sess
    where local_day <= v_today
    order by local_day desc
  ),
  streak_calc as (
    select count(*)::int as streak
    from (
      select local_day,
             v_today - row_number() over (order by local_day desc)::int + 1 as expected_day
      from active_days
    ) d
    where local_day = expected_day
       or (not exists (select 1 from active_days where local_day = v_today)
           and local_day = expected_day - 1)
  )
  select jsonb_build_object(
    'today_seconds', (select today_sec from totals),
    'week_seconds', (select week_sec from totals),
    'month_seconds', (select month_sec from totals),
    'team_streak', coalesce((select streak from streak_calc), 0),
    'top_subjects', coalesce((select jsonb_agg(row_to_json(top_subjects)) from top_subjects), '[]'::jsonb),
    'members', coalesce((select jsonb_agg(row_to_json(member_contrib)) from member_contrib), '[]'::jsonb),
    'heatmap', coalesce((select jsonb_agg(row_to_json(heatmap)) from heatmap), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

create or replace function public.get_team_activity_feed(
  p_team_id uuid,
  p_limit int default 20
)
returns table (
  id uuid,
  kind text,
  actor_id uuid,
  actor_name text,
  summary text,
  occurred_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_team_member(p_team_id) then
    raise exception 'Access denied';
  end if;

  return query
  (
    select
      s.id,
      'session'::text as kind,
      s.user_id as actor_id,
      p.full_name as actor_name,
      ('Studied ' || s.subject || ' (' || round(s.focus_seconds / 60.0) || 'm)')::text as summary,
      s.ended_at as occurred_at
    from public.study_sessions s
    join public.profiles p on p.id = s.user_id
    where s.team_id = p_team_id
    order by s.ended_at desc
    limit p_limit
  )
  union all
  (
    select
      tm.user_id as id,
      'member_joined'::text as kind,
      tm.user_id as actor_id,
      p.full_name as actor_name,
      'Joined the team'::text as summary,
      tm.joined_at as occurred_at
    from public.team_members tm
    join public.profiles p on p.id = tm.user_id
    where tm.team_id = p_team_id
    order by tm.joined_at desc
    limit p_limit
  )
  order by occurred_at desc
  limit p_limit;
end;
$$;
