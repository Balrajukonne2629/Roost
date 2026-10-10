-- ==============================================================================
-- Migration: 20261010000000_harden_study_sessions_and_rls.sql
-- Description: Stage 1 Database Hardening for Roost Study Sessions
--
-- Invariants enforced:
--   1. Focus duration upper bound: focus_seconds <= 21600 (6 hours)
--   2. Nonnegative duration bounds: focus_seconds >= 0 AND break_seconds >= 0
--   3. Own-row DELETE capability: auth.uid() = user_id
--
-- Safety and Historical Data Policy:
--   - Added with NOT VALID to prevent migration aborts on legacy datasets,
--     guaranteeing zero historical data tampering and zero downtime.
--   - New INSERT and UPDATE statements are strictly validated.
--   - Preserves existing SELECT policy for team collaboration / streak calculations.
-- ==============================================================================

-- 1. Close RLS DELETE capability gap (own-row deletion only)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'study_sessions'
      AND policyname = 'users delete own study_sessions'
  ) THEN
    CREATE POLICY "users delete own study_sessions" ON public.study_sessions
      FOR DELETE TO authenticated USING (auth.uid() = user_id);
  END IF;
END $$;

-- 2. Add duration integrity constraints using NOT VALID for zero-downtime historical safety
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'study_sessions_focus_seconds_max'
  ) THEN
    ALTER TABLE public.study_sessions
      ADD CONSTRAINT study_sessions_focus_seconds_max
      CHECK (focus_seconds <= 21600) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'study_sessions_duration_non_negative'
  ) THEN
    ALTER TABLE public.study_sessions
      ADD CONSTRAINT study_sessions_duration_non_negative
      CHECK (focus_seconds >= 0 AND break_seconds >= 0) NOT VALID;
  END IF;
END $$;
