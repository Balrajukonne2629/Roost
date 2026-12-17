-- Migration 0012: One-level subtasks (parent_id), project rename RLS, and assignee/comment isolation

-- 1. parent_id on tasks for 1-level subtasks
alter table public.tasks
  add column if not exists parent_id uuid references public.tasks(id) on delete cascade;

create index if not exists tasks_parent_idx
  on public.tasks (parent_id)
  where parent_id is not null;

create or replace function public.enforce_task_parent_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_parent record;
begin
  if new.parent_id is null then
    return new;
  end if;

  if new.parent_id = new.id then
    raise exception 'Task cannot be its own parent' using errcode = '23514';
  end if;

  select id, team_id, scope, parent_id
  into v_parent
  from public.tasks
  where id = new.parent_id;

  if not found then
    raise exception 'Parent task not found' using errcode = '23503';
  end if;

  if v_parent.parent_id is not null then
    raise exception 'Subtasks are limited to one level' using errcode = '23514';
  end if;

  if v_parent.team_id <> new.team_id or v_parent.scope <> new.scope then
    raise exception 'Subtask must match parent team and scope' using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists tasks_enforce_parent_integrity on public.tasks;
create trigger tasks_enforce_parent_integrity
  before insert or update of parent_id, team_id, scope on public.tasks
  for each row execute function public.enforce_task_parent_integrity();

-- 2. Projects UPDATE policy (creator or admin) for inline rename
drop policy if exists "projects_update_owner_or_admin" on public.projects;
create policy "projects_update_owner_or_admin" on public.projects for update to public
  using (created_by = (select auth.uid()) or public.is_team_admin(team_id))
  with check (created_by = (select auth.uid()) or public.is_team_admin(team_id));

-- 3. Harden task_assignees: team scope only, assignee must be in same team
drop policy if exists "task_assignees_team" on public.task_assignees;
create policy "task_assignees_team" on public.task_assignees for all to public
  using (
    exists (
      select 1 from public.tasks t
      where t.id = task_assignees.task_id
        and t.scope = 'team'
        and public.is_team_member(t.team_id)
    )
  )
  with check (
    exists (
      select 1 from public.tasks t
      join public.team_members tm on tm.team_id = t.team_id and tm.user_id = task_assignees.user_id
      where t.id = task_assignees.task_id
        and t.scope = 'team'
        and public.is_team_member(t.team_id)
    )
  );

-- 4. Harden task_comments: task must belong to same team and respect personal/team scope
drop policy if exists "task_comments_team" on public.task_comments;
create policy "task_comments_team" on public.task_comments for all to public
  using (
    exists (
      select 1 from public.tasks t
      where t.id = task_comments.task_id
        and t.team_id = task_comments.team_id
        and public.is_team_member(t.team_id)
        and (t.scope = 'team' or t.creator_id = (select auth.uid()))
    )
  )
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.tasks t
      where t.id = task_comments.task_id
        and t.team_id = task_comments.team_id
        and public.is_team_member(t.team_id)
        and (t.scope = 'team' or t.creator_id = (select auth.uid()))
    )
  );
