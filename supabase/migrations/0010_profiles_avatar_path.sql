-- Migration 0010: Add avatar_path to profiles for private avatars bucket
alter table public.profiles add column if not exists avatar_path text;
