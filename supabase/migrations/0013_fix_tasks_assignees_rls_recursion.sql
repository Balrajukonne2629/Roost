-- Migration 0013: Break tasks <-> task_assignees RLS recursion via SECURITY DEFINER helper

create or replace function public.is_task_assignee(p_task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.task_assignees ta
    where ta.task_id = p_task_id
      and ta.user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_task_assignee(uuid) from public;
grant execute on function public.is_task_assignee(uuid) to authenticated;

drop policy if exists "tasks_update_owner_admin_or_assignee" on public.tasks;
create policy "tasks_update_owner_admin_or_assignee" on public.tasks for update to public
  using (
    (scope = 'personal'::text and creator_id = (select auth.uid()))
    or (
      scope = 'team'::text
      and public.is_team_member(team_id)
      and (
        creator_id = (select auth.uid())
        or public.is_team_admin(team_id)
        or public.is_task_assignee(id)
      )
    )
  );
