-- ============================================================
-- Roost v4.1 Phase 1 — Persistence Foundation
-- Additive only. No DROP, no destructive changes, no backfill.
-- All new columns are nullable unless stated otherwise.
-- Existing rows are untouched.
-- ============================================================

-- ── PART 1: profiles.timezone ────────────────────────────────────────────────
-- IANA timezone identifier (e.g. Asia/Kolkata). NULL until first captured.
-- Existing users remain NULL — no historical timezone is invented.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS timezone text;

COMMENT ON COLUMN public.profiles.timezone IS
  'IANA timezone identifier (e.g. Asia/Kolkata, America/New_York). NULL until captured from the client.';

-- ── PART 2: study_sessions historical context ────────────────────────────────
-- All three columns are NULL for existing sessions — no backfill.
-- checkpoint_seconds: the user-selected checkpoint milestone in seconds.
-- pause_count: number of meaningful pause/break transitions in the session.
-- session_outcome: terminal lifecycle outcome of the session.
ALTER TABLE public.study_sessions
  ADD COLUMN IF NOT EXISTS checkpoint_seconds integer,
  ADD COLUMN IF NOT EXISTS pause_count       integer,
  ADD COLUMN IF NOT EXISTS session_outcome   text;

-- Only 'completed' is valid for now. NULL = old/unknown session.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'study_sessions_outcome_check'
  ) THEN
    ALTER TABLE public.study_sessions
      ADD CONSTRAINT study_sessions_outcome_check
      CHECK (session_outcome IS NULL OR session_outcome = 'completed');
  END IF;
END $$;

COMMENT ON COLUMN public.study_sessions.checkpoint_seconds IS
  'User-selected focus milestone in seconds when session was started. NULL if none was set or session pre-dates v4.1.';
COMMENT ON COLUMN public.study_sessions.pause_count IS
  'Number of meaningful pause/break transitions during the session. NULL for sessions before v4.1.';
COMMENT ON COLUMN public.study_sessions.session_outcome IS
  'Terminal outcome of the session. completed = user explicitly stopped. NULL = pre-v4.1 session.';

-- ── PART 3: todos.completed_at and todos.activity_id ────────────────────────
-- completed_at: set when status→done, cleared when status reverts. NULL for existing tasks.
-- activity_id: optional link to a study_activities row; existing tasks remain unaffected.
ALTER TABLE public.todos
  ADD COLUMN IF NOT EXISTS completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS activity_id  uuid REFERENCES public.study_activities(id) ON DELETE SET NULL;

-- Partial index — only rows with an activity set, for efficient join queries.
CREATE INDEX IF NOT EXISTS todos_activity_id_idx
  ON public.todos(activity_id)
  WHERE activity_id IS NOT NULL;

COMMENT ON COLUMN public.todos.completed_at IS
  'Timestamp when the task was last marked done. Cleared to NULL when un-completed. NULL for pre-v4.1 tasks.';
COMMENT ON COLUMN public.todos.activity_id IS
  'Optional link to a study_activities row. NULL for general tasks.';

-- ── PART 4: study_goals (new table) ─────────────────────────────────────────
-- Persistent historical goal records. Goals are archived (not deleted) on replacement.
CREATE TABLE IF NOT EXISTS public.study_goals (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  goal_type     text        NOT NULL CHECK (goal_type IN ('weekly', 'monthly', 'activity')),
  name          text        NOT NULL,
  target_hours  numeric     NOT NULL CHECK (target_hours > 0),
  -- Denormalized activity name for display without a join; kept in sync on create.
  activity_name text,
  -- Optional FK to study_activities; ON DELETE SET NULL preserves historical record.
  activity_id   uuid        REFERENCES public.study_activities(id) ON DELETE SET NULL,
  starts_at     timestamptz NOT NULL DEFAULT now(),
  ends_at       timestamptz,           -- NULL = still active
  status        text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  -- Integrity: ends_at must not precede starts_at.
  CONSTRAINT study_goals_ends_at_after_starts_at
    CHECK (ends_at IS NULL OR ends_at >= starts_at)
);

-- Grants
GRANT SELECT, INSERT, UPDATE ON public.study_goals TO authenticated;
GRANT ALL ON public.study_goals TO service_role;

-- No DELETE grant — goals are archived, never hard-deleted by the application.

-- RLS
ALTER TABLE public.study_goals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "study_goals_select_own" ON public.study_goals;
CREATE POLICY "study_goals_select_own" ON public.study_goals
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "study_goals_insert_own" ON public.study_goals;
CREATE POLICY "study_goals_insert_own" ON public.study_goals
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "study_goals_update_own" ON public.study_goals;
CREATE POLICY "study_goals_update_own" ON public.study_goals
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Indexes for expected query patterns:
-- (1) Load active goals for a user.
CREATE INDEX IF NOT EXISTS study_goals_user_status_idx
  ON public.study_goals(user_id, status);

-- (2) Chronological goal history for a user (e.g. for Hive).
CREATE INDEX IF NOT EXISTS study_goals_user_starts_at_idx
  ON public.study_goals(user_id, starts_at DESC);

-- updated_at trigger (reuses the existing touch_updated_at function).
DROP TRIGGER IF EXISTS study_goals_updated_at ON public.study_goals;
CREATE TRIGGER study_goals_updated_at
  BEFORE UPDATE ON public.study_goals
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.study_goals REPLICA IDENTITY FULL;

COMMENT ON TABLE public.study_goals IS
  'Persistent historical study goals. Goals are archived (status=archived, ends_at set) instead of deleted.';
