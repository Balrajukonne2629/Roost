-- ============================================================
-- Roost v4.3 Migration
-- 1. Composite index on study_sessions(user_id, activity_id) for activity aggregation performance
-- 2. RLS policy allowing group members to read study_activities referenced in shared group todos
-- Additive only. No destructive drops.
-- ============================================================

-- ── PART 1: Performance Index ───────────────────────────────
CREATE INDEX IF NOT EXISTS study_sessions_user_activity_idx
  ON public.study_sessions(user_id, activity_id)
  WHERE activity_id IS NOT NULL;

-- ── PART 2: RLS Shared Group Activities ─────────────────────
DROP POLICY IF EXISTS "study_activities_select_shared_todos" ON public.study_activities;
CREATE POLICY "study_activities_select_shared_todos" ON public.study_activities
  FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.todos t
      WHERE t.activity_id = study_activities.id
        AND t.scope = 'group'
    )
  );
