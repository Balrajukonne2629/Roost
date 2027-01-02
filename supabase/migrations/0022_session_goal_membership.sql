begin;

drop policy if exists "study_sessions_delete_owner" on public.study_sessions;

create policy "study_sessions_delete_owner" on public.study_sessions
  for delete to authenticated
  using (user_id = (select auth.uid()) and public.is_team_member(team_id));

drop policy if exists "goals_all_owner" on public.goals;

-- Owners retain read access to their own history across membership changes.
create policy "goals_select_owner" on public.goals
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "goals_insert_owner" on public.goals
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_team_member(team_id));

create policy "goals_update_owner" on public.goals
  for update to authenticated
  using (user_id = (select auth.uid()) and public.is_team_member(team_id))
  with check (user_id = (select auth.uid()) and public.is_team_member(team_id));

create policy "goals_delete_owner" on public.goals
  for delete to authenticated
  using (user_id = (select auth.uid()) and public.is_team_member(team_id));

-- Keep attribution immutable even for writes that bypass RLS.
create function public.prevent_goal_team_id_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.team_id is distinct from old.team_id then
    raise exception 'team_id is immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger goals_prevent_team_id_change
  before update of team_id on public.goals
  for each row execute function public.prevent_goal_team_id_change();

commit;
