-- ==============================================================================
-- Migration: 20261014000000_add_edited_at_to_study_sessions.sql
-- Description: Add durable edit metadata to study_sessions table
-- Enforces:
--   1. Added safely via ADD COLUMN IF NOT EXISTS
--   2. Default NULL so newly created or historical sessions are not marked edited
--   3. Explicitly set upon successful manual edit in SessionEditorDialog
-- ==============================================================================

ALTER TABLE public.study_sessions
  ADD COLUMN IF NOT EXISTS edited_at timestamptz DEFAULT NULL;

COMMENT ON COLUMN public.study_sessions.edited_at IS
  'Timestamp when the study session was manually modified or edited. NULL for pristine/unedited sessions.';
