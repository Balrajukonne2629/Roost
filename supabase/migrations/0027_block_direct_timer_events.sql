begin;

revoke insert on public.session_events
from public, anon, authenticated;

drop policy session_events_insert_owner
on public.session_events;

commit;
