-- Migration 0014: Atomic mail_quota table & consume_mail_quota RPC (service_role only)

create table if not exists public.mail_quota (
  scope text not null,
  key text not null,
  day date not null default current_date,
  count int not null default 0,
  primary key (scope, key, day)
);

alter table public.mail_quota enable row level security;
-- No client policies: authenticated and anon have zero access; service_role bypasses RLS.

create or replace function public.consume_mail_quota(
  p_scope text,
  p_key text,
  p_limit int
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  if p_limit <= 0 then
    return false;
  end if;

  delete from public.mail_quota where day < current_date - 7;

  insert into public.mail_quota (scope, key, day, count)
  values (p_scope, p_key, current_date, 1)
  on conflict (scope, key, day) do update
    set count = public.mail_quota.count + 1
    where public.mail_quota.count < p_limit
  returning count into v_count;

  return found;
end;
$$;

revoke all on function public.consume_mail_quota(text, text, int) from public, authenticated, anon;
grant execute on function public.consume_mail_quota(text, text, int) to service_role;
