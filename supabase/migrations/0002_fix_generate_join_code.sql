-- Migration 0002: Use built-in gen_random_uuid() in generate_join_code() (pgcrypto lives in extensions schema on Supabase)
create or replace function public.generate_join_code()
returns text
language sql
volatile
as $$
  select upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
$$;
