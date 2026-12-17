-- Migration 0016: Enable REPLICA IDENTITY FULL on live_status so Supabase Realtime team_id-filtered DELETE events deliver
alter table public.live_status replica identity full;
