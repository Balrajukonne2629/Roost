-- Migration 0007: Email delivery audit logs (service-role writes, admin/recipient reads)

create table public.email_logs (
  id uuid primary key default gen_random_uuid(),
  team_id uuid references public.teams(id) on delete set null,
  user_id uuid references public.profiles(id) on delete set null,
  recipient_email text not null,
  template text not null check (template in ('team_invite', 'join_approved', 'join_denied', 'announcement')),
  subject text not null,
  status text not null check (status in ('sent', 'failed')),
  error text,
  created_at timestamptz not null default now()
);

create index email_logs_team_created_idx on public.email_logs (team_id, created_at desc);

alter table public.email_logs enable row level security;

-- Only team admins or the targeted user can read email logs; writes come from Edge Function (service_role)
create policy "email_logs_select_admin_or_self"
  on public.email_logs for select
  using (
    user_id = auth.uid()
    or (team_id is not null and public.is_team_admin(team_id))
  );
