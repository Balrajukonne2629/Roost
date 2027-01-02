-- Migration 0017: Batch 1 security hardening (audit items #1, #2, #3, #19, #20, #21, #22)

-- ---------------------------------------------------------------------------
-- 1. UPDATE WITH CHECK (+ is_team_member) & immutable team_id / task guards
-- ---------------------------------------------------------------------------

create or replace function public.prevent_team_id_change()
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

create or replace function public.enforce_task_immutable_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.team_id is distinct from old.team_id then
    raise exception 'team_id is immutable' using errcode = '42501';
  end if;
  if old.scope = 'team' and new.scope = 'personal' then
    raise exception 'Cannot change team task scope to personal' using errcode = '42501';
  end if;
  if new.creator_id is distinct from old.creator_id
     and old.creator_id is distinct from (select auth.uid()) then
    raise exception 'Only the task owner can change creator_id' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists announcements_prevent_team_id_change on public.announcements;
create trigger announcements_prevent_team_id_change
  before update of team_id on public.announcements
  for each row execute function public.prevent_team_id_change();

drop trigger if exists calendar_events_prevent_team_id_change on public.calendar_events;
create trigger calendar_events_prevent_team_id_change
  before update of team_id on public.calendar_events
  for each row execute function public.prevent_team_id_change();

drop trigger if exists study_sessions_prevent_team_id_change on public.study_sessions;
create trigger study_sessions_prevent_team_id_change
  before update of team_id on public.study_sessions
  for each row execute function public.prevent_team_id_change();

drop trigger if exists vault_items_prevent_team_id_change on public.vault_items;
create trigger vault_items_prevent_team_id_change
  before update of team_id on public.vault_items
  for each row execute function public.prevent_team_id_change();

drop trigger if exists projects_prevent_team_id_change on public.projects;
create trigger projects_prevent_team_id_change
  before update of team_id on public.projects
  for each row execute function public.prevent_team_id_change();

drop trigger if exists tasks_enforce_immutable_fields on public.tasks;
create trigger tasks_enforce_immutable_fields
  before update of team_id, scope, creator_id on public.tasks
  for each row execute function public.enforce_task_immutable_fields();

-- Explicit WITH CHECK matching USING plus is_team_member(team_id)
drop policy if exists "announcements_update_author_or_admin" on public.announcements;
create policy "announcements_update_author_or_admin" on public.announcements for update to public
  using (((author_id = (select auth.uid())) or public.is_team_admin(team_id)))
  with check (
    ((author_id = (select auth.uid())) or public.is_team_admin(team_id))
    and public.is_team_member(team_id)
  );

drop policy if exists "calendar_update_owner_or_admin" on public.calendar_events;
create policy "calendar_update_owner_or_admin" on public.calendar_events for update to public
  using (
    (visibility = 'personal'::text and creator_id = (select auth.uid()))
    or (visibility = 'team'::text and (creator_id = (select auth.uid()) or public.is_team_admin(team_id)))
  )
  with check (
    (
      (visibility = 'personal'::text and creator_id = (select auth.uid()))
      or (visibility = 'team'::text and (creator_id = (select auth.uid()) or public.is_team_admin(team_id)))
    )
    and public.is_team_member(team_id)
  );

drop policy if exists "study_sessions_update_owner" on public.study_sessions;
create policy "study_sessions_update_owner" on public.study_sessions for update to public
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and public.is_team_member(team_id));

drop policy if exists "vault_update_author_or_admin" on public.vault_items;
create policy "vault_update_author_or_admin" on public.vault_items for update to public
  using (((uploader_id = (select auth.uid())) or public.is_team_admin(team_id)))
  with check (
    ((uploader_id = (select auth.uid())) or public.is_team_admin(team_id))
    and public.is_team_member(team_id)
  );

drop policy if exists "projects_update_owner_or_admin" on public.projects;
create policy "projects_update_owner_or_admin" on public.projects for update to public
  using (created_by = (select auth.uid()) or public.is_team_admin(team_id))
  with check (
    (created_by = (select auth.uid()) or public.is_team_admin(team_id))
    and public.is_team_member(team_id)
  );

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
  )
  with check (
    public.is_team_member(team_id)
    and (
      (scope = 'personal'::text and creator_id = (select auth.uid()))
      or (
        scope = 'team'::text
        and (
          creator_id = (select auth.uid())
          or public.is_team_admin(team_id)
          or public.is_task_assignee(id)
        )
      )
    )
  );

-- ---------------------------------------------------------------------------
-- 2. Lock profiles.email, sync from auth.users, check JWT email in accept_invite
-- ---------------------------------------------------------------------------

create or replace function public.prevent_profile_email_edit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon')
     and new.email is distinct from old.email then
    raise exception 'profiles.email cannot be edited directly' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_prevent_email_edit on public.profiles;
create trigger profiles_prevent_email_edit
  before update of email on public.profiles
  for each row execute function public.prevent_profile_email_edit();

create or replace function public.handle_user_email_updated()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles
  set email = coalesce(new.email, '')
  where id = new.id;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_updated on auth.users;
create trigger on_auth_user_email_updated
  after update of email on auth.users
  for each row execute function public.handle_user_email_updated();

-- ---------------------------------------------------------------------------
-- 3, 20, 21. accept_invite (JWT email + active team), soft_delete_team
--            (remove team_members + one-time cleanup), FOR UPDATE locks
-- ---------------------------------------------------------------------------

create or replace function public.accept_invite(p_invite_id uuid)
returns public.invites
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text := lower(coalesce((select auth.jwt() ->> 'email'), ''));
  v_inv public.invites;
  v_deleted_at timestamptz;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  if exists (select 1 from public.team_members where user_id = v_uid) then
    raise exception 'Already in a team';
  end if;

  select * into v_inv from public.invites where id = p_invite_id for update;
  if v_inv.id is null then raise exception 'Invite not found'; end if;
  if v_email = '' or lower(v_inv.email) <> v_email then
    raise exception 'Not your invite';
  end if;
  if v_inv.status <> 'pending' or v_inv.expires_at < now() then
    raise exception 'Invite is no longer valid';
  end if;

  select t.deleted_at into v_deleted_at
  from public.teams t
  where t.id = v_inv.team_id
  for share;
  if not found or v_deleted_at is not null then
    raise exception 'Team not found';
  end if;

  update public.invites set status = 'accepted' where id = v_inv.id returning * into v_inv;
  insert into public.team_members (team_id, user_id, role) values (v_inv.team_id, v_uid, 'member');
  delete from public.join_requests where user_id = v_uid and status = 'pending';
  return v_inv;
end;
$$;

create or replace function public.set_member_role(p_team_id uuid, p_user_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_count int;
begin
  perform 1 from public.teams where id = p_team_id and deleted_at is null for update;
  if not found then raise exception 'Team not found'; end if;

  if not public.is_team_admin(p_team_id) then raise exception 'Admin required'; end if;
  if p_role not in ('member', 'admin') then raise exception 'Invalid role'; end if;

  if p_role = 'member' then
    select count(*) into v_admin_count
    from public.team_members
    where team_id = p_team_id and role = 'admin';
    if v_admin_count <= 1 and exists (
      select 1 from public.team_members where team_id = p_team_id and user_id = p_user_id and role = 'admin'
    ) then
      raise exception 'Cannot demote the last admin';
    end if;
  end if;

  update public.team_members set role = p_role where team_id = p_team_id and user_id = p_user_id;
  if not found then raise exception 'Member not found'; end if;
end;
$$;

create or replace function public.remove_team_member(p_team_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_count int;
begin
  perform 1 from public.teams where id = p_team_id and deleted_at is null for update;
  if not found then raise exception 'Team not found'; end if;

  if not public.is_team_admin(p_team_id) then raise exception 'Admin required'; end if;
  if p_user_id = (select auth.uid()) then raise exception 'Use leave_team to leave'; end if;

  if exists (select 1 from public.team_members where team_id = p_team_id and user_id = p_user_id and role = 'admin') then
    select count(*) into v_admin_count from public.team_members where team_id = p_team_id and role = 'admin';
    if v_admin_count <= 1 then raise exception 'Cannot remove the last admin'; end if;
  end if;

  delete from public.team_members where team_id = p_team_id and user_id = p_user_id;
  if not found then raise exception 'Member not found'; end if;
end;
$$;

create or replace function public.leave_team()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_tm public.team_members;
  v_admin_count int;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  select * into v_tm from public.team_members where user_id = v_uid;
  if v_tm.user_id is null then raise exception 'Not in a team'; end if;

  perform 1 from public.teams where id = v_tm.team_id and deleted_at is null for update;
  if not found then raise exception 'Team not found'; end if;

  -- Re-read membership under the team lock in case role/membership changed concurrently.
  select * into v_tm from public.team_members where team_id = v_tm.team_id and user_id = v_uid for update;
  if v_tm.user_id is null then raise exception 'Not in a team'; end if;

  if v_tm.role = 'admin' then
    select count(*) into v_admin_count from public.team_members where team_id = v_tm.team_id and role = 'admin';
    if v_admin_count <= 1 then
      raise exception 'Last admin must promote another admin or delete the team before leaving';
    end if;
  end if;

  delete from public.team_members where team_id = v_tm.team_id and user_id = v_uid;
end;
$$;

create or replace function public.soft_delete_team(p_team_id uuid, p_confirm_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  select name into v_name from public.teams where id = p_team_id and deleted_at is null for update;
  if v_name is null then raise exception 'Team not found'; end if;
  if not public.is_team_admin(p_team_id) then raise exception 'Admin required'; end if;
  if trim(p_confirm_name) <> v_name then raise exception 'Team name confirmation does not match'; end if;

  update public.teams set deleted_at = now() where id = p_team_id;
  delete from public.team_members where team_id = p_team_id;
end;
$$;

-- One-time cleanup: free members still attached to already soft-deleted teams
delete from public.team_members tm
using public.teams t
where t.id = tm.team_id
  and t.deleted_at is not null;

-- ---------------------------------------------------------------------------
-- 19. Split task_comments & task_assignees FOR ALL policies
--     task_assignees rule: task creator, team admin, or existing assignee
--     may insert/update/delete assignees on a team task.
-- ---------------------------------------------------------------------------

drop policy if exists "task_comments_team" on public.task_comments;

create policy "task_comments_select_team" on public.task_comments for select to public
  using (
    exists (
      select 1 from public.tasks t
      where t.id = task_comments.task_id
        and t.team_id = task_comments.team_id
        and public.is_team_member(t.team_id)
        and (t.scope = 'team' or t.creator_id = (select auth.uid()))
    )
  );

create policy "task_comments_insert_team" on public.task_comments for insert to public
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

create policy "task_comments_update_author" on public.task_comments for update to public
  using (
    user_id = (select auth.uid())
    and exists (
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

create policy "task_comments_delete_author_or_admin" on public.task_comments for delete to public
  using (
    exists (
      select 1 from public.tasks t
      where t.id = task_comments.task_id
        and t.team_id = task_comments.team_id
        and public.is_team_member(t.team_id)
        and (
          (user_id = (select auth.uid()) and (t.scope = 'team' or t.creator_id = (select auth.uid())))
          or (t.scope = 'team' and public.is_team_admin(t.team_id))
        )
    )
  );

drop policy if exists "task_assignees_team" on public.task_assignees;

create policy "task_assignees_select_team" on public.task_assignees for select to public
  using (
    exists (
      select 1 from public.tasks t
      where t.id = task_assignees.task_id
        and t.scope = 'team'
        and public.is_team_member(t.team_id)
    )
  );

create policy "task_assignees_insert_authorized" on public.task_assignees for insert to public
  with check (
    exists (
      select 1 from public.tasks t
      join public.team_members tm on tm.team_id = t.team_id and tm.user_id = task_assignees.user_id
      where t.id = task_assignees.task_id
        and t.scope = 'team'
        and public.is_team_member(t.team_id)
        and (
          t.creator_id = (select auth.uid())
          or public.is_team_admin(t.team_id)
          or public.is_task_assignee(t.id)
        )
    )
  );

create policy "task_assignees_update_authorized" on public.task_assignees for update to public
  using (
    exists (
      select 1 from public.tasks t
      where t.id = task_assignees.task_id
        and t.scope = 'team'
        and public.is_team_member(t.team_id)
        and (
          t.creator_id = (select auth.uid())
          or public.is_team_admin(t.team_id)
          or public.is_task_assignee(t.id)
        )
    )
  )
  with check (
    exists (
      select 1 from public.tasks t
      join public.team_members tm on tm.team_id = t.team_id and tm.user_id = task_assignees.user_id
      where t.id = task_assignees.task_id
        and t.scope = 'team'
        and public.is_team_member(t.team_id)
        and (
          t.creator_id = (select auth.uid())
          or public.is_team_admin(t.team_id)
          or public.is_task_assignee(t.id)
        )
    )
  );

create policy "task_assignees_delete_authorized" on public.task_assignees for delete to public
  using (
    exists (
      select 1 from public.tasks t
      where t.id = task_assignees.task_id
        and t.scope = 'team'
        and public.is_team_member(t.team_id)
        and (
          t.creator_id = (select auth.uid())
          or public.is_team_admin(t.team_id)
          or public.is_task_assignee(t.id)
        )
    )
  );

-- ---------------------------------------------------------------------------
-- 22. Safe UUID parsing for roost-vault storage policies (deny instead of 22P02)
-- ---------------------------------------------------------------------------

create or replace function public.safe_uuid(p_text text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when p_text ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      then p_text::uuid
    else null
  end;
$$;

drop policy if exists "vault_storage_select_team" on storage.objects;
create policy "vault_storage_select_team" on storage.objects for select to public
  using (
    bucket_id = 'roost-vault'
    and public.is_team_member(public.safe_uuid((storage.foldername(name))[1]))
  );

drop policy if exists "vault_storage_insert_own" on storage.objects;
create policy "vault_storage_insert_own" on storage.objects for insert to public
  with check (
    bucket_id = 'roost-vault'
    and public.is_team_member(public.safe_uuid((storage.foldername(name))[1]))
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );

drop policy if exists "vault_storage_delete_own_or_admin" on storage.objects;
create policy "vault_storage_delete_own_or_admin" on storage.objects for delete to public
  using (
    bucket_id = 'roost-vault'
    and public.is_team_member(public.safe_uuid((storage.foldername(name))[1]))
    and (
      (storage.foldername(name))[2] = (select auth.uid())::text
      or public.is_team_admin(public.safe_uuid((storage.foldername(name))[1]))
    )
  );
