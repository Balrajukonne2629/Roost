-- Integration checks for 0033. Only generated fixtures, all rolled back.
begin;
create temporary table widget_checks (
  n integer generated always as identity, fixture text, test text, result text
) on commit drop;
do $test$
declare
  admin_id uuid := gen_random_uuid();
  member_id uuid := gen_random_uuid();
  team uuid;
  sid uuid;
  start_time timestamptz;
  stamp timestamptz;
  invalid timestamptz;
  scenario text;
  timing text;
  timer public.active_sessions;
  departed timestamptz;
begin
  insert into auth.users (id,instance_id,aud,role,email,raw_user_meta_data,created_at,updated_at)
  select u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
         u::text || '@roost-test.local', '{}', now(), now()
  from unnest(array[admin_id,member_id]) u;
  foreach scenario in array array['removal','team deletion'] loop
    team := gen_random_uuid();
    sid := gen_random_uuid();
    insert into public.teams(id,name,slug,join_code,created_by)
      values (team,'Tap test','tap-' || left(team::text,12),public.generate_join_code(),admin_id);
    insert into public.team_members(team_id,user_id,role)
      values (team,admin_id,'admin'), (team,member_id,'member');
    perform set_config('request.jwt.claim.sub',member_id::text,true);
    start_time := (public.start_session(team,'Test',null,sid)).started_at;
    foreach invalid in array array[start_time - interval '1 second', clock_timestamp() + interval '2 minutes'] loop
      timing := case when invalid < start_time then 'before start' else 'future' end;
      begin
        perform public.take_break(sid,0,invalid);
        raise exception 'Invalid Break accepted';
      exception when sqlstate '22023' then
        insert into widget_checks values (default,scenario,'Break ' || timing,sqlstate || ' ' || sqlerrm);
      end;
      begin
        perform public.stop_session(sid,0,invalid);
        raise exception 'Invalid Stop accepted';
      exception when sqlstate '22023' then
        insert into widget_checks values (default,scenario,'Stop ' || timing,sqlstate || ' ' || sqlerrm);
      end;
    end loop;
    perform set_config('request.jwt.claim.sub',admin_id::text,true);
    begin
      perform public.take_break(sid,0,clock_timestamp());
      raise exception 'Wrong owner accepted';
    exception when sqlstate '42501' then
      insert into widget_checks values (default,scenario,'Wrong owner Break',sqlstate || ' ' || sqlerrm);
    end;
    perform set_config('request.jwt.claim.sub',member_id::text,true);
    stamp := clock_timestamp();
    timer := public.take_break(sid,0,stamp);
    if (timer.state,timer.seq,timer.state_since) is distinct from ('break'::text,1,stamp) then
      raise exception 'Unexpected Break result';
    end if;
    insert into widget_checks values (default,scenario,'Break',timer.state || ' seq=' || timer.seq || ' at tap');
    begin
      perform public.resume_session(sid,1,stamp - interval '1 microsecond');
      raise exception 'Resume before break accepted';
    exception when sqlstate '22023' then
      insert into widget_checks values (default,scenario,'Resume before Break',sqlstate || ' ' || sqlerrm);
    end;
    begin
      perform public.resume_session(sid,0,clock_timestamp());
      raise exception 'Stale resume accepted';
    exception when sqlstate '22023' then
      insert into widget_checks values (default,scenario,'Stale Resume',sqlstate || ' ' || sqlerrm);
    end;
    stamp := clock_timestamp();
    timer := public.resume_session(sid,1,stamp);
    if (timer.state,timer.seq,timer.state_since) is distinct from ('studying'::text,2,stamp) then
      raise exception 'Unexpected Resume result';
    end if;
    insert into widget_checks values (default,scenario,'Resume',timer.state || ' seq=' || timer.seq || ' at tap');
    stamp := clock_timestamp();
    perform set_config('request.jwt.claim.sub',admin_id::text,true);
    if scenario = 'removal' then
      perform public.remove_team_member(team,member_id);
    else
      perform public.soft_delete_team(team,'Tap test');
    end if;
    perform set_config('request.jwt.claim.sub',member_id::text,true);
    select ended_at into strict departed from public.study_sessions where id=sid;
    if departed <= stamp or exists(select from public.active_sessions where session_id=sid) then
      raise exception 'Missing automatic departure stop';
    end if;
    insert into widget_checks values (default,scenario,'Departure','Auto-stopped ' || departed);
    begin
      perform public.stop_session(sid,2,clock_timestamp() + interval '1 second');
      raise exception 'Future departure stop accepted';
    exception when sqlstate '22023' then
      insert into widget_checks values (default,scenario,'Future Stop after departure',sqlstate || ' ' || sqlerrm);
    end;
    begin
      perform public.stop_session(sid,2,clock_timestamp());
      raise exception 'Later departure stop accepted';
    exception when sqlstate '22023' then
      insert into widget_checks values (default,scenario,'Later nonfuture Stop',sqlstate || ' ' || sqlerrm);
    end;
    perform public.stop_session(sid,2,stamp);
    if not exists (select from public.study_sessions where id=sid and ended_at=stamp) then
      raise exception 'Earlier tap not applied';
    end if;
    insert into widget_checks values (default,scenario,'Earlier Stop','Corrected to ' || stamp);
    perform public.stop_session(sid,2,stamp);
    if not exists (select 1 from public.study_sessions where id=sid and ended_at=stamp)
       or (select count(*) from public.session_events where session_id=sid and event_type='stop') <> 1 then
      raise exception 'Unexpected departure summary';
    end if;
    insert into widget_checks values (default,scenario,'Identical retry','One stop and one unchanged summary');
  end loop;
end;
$test$;
select * from widget_checks order by n;
rollback;
