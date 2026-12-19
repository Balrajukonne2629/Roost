-- Calendar attribution is immutable for everyone,
-- including the creator and team administrators.

create or replace function public.prevent_calendar_creator_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.creator_id is distinct from old.creator_id then
    raise exception 'calendar creator_id is immutable'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger calendar_events_prevent_creator_change
  before update of creator_id
  on public.calendar_events
  for each row
  execute function public.prevent_calendar_creator_change();

-- Require active membership for calendar deletion,
-- including deletes without WHERE or RETURNING.

drop policy "calendar_delete_owner_or_admin"
  on public.calendar_events;

create policy "calendar_delete_owner_or_admin"
  on public.calendar_events
  for delete
  to authenticated
  using (
    public.is_team_member(team_id)
    and (
      creator_id = (select auth.uid())
      or (
        visibility = 'team'
        and public.is_team_admin(team_id)
      )
    )
  );
