-- ============================================================
-- Roost v4.2 Production Fix — Todos & Calendar RLS Update Policies
-- Fixes group tasks and team updates being blocked by creator-only RLS.
-- ============================================================

-- -- 1. TODOS UPDATE POLICY -----------------------------------------------
DROP POLICY IF EXISTS "todos_update_creator" ON public.todos;
DROP POLICY IF EXISTS "todos_update_creator_or_group" ON public.todos;

CREATE POLICY "todos_update_creator_or_group" ON public.todos
  FOR UPDATE TO authenticated
  USING (
    creator_id = auth.uid()
    OR scope = 'group'
    OR auth.uid()::text = ANY(assignees::text[])
  )
  WITH CHECK (
    creator_id = auth.uid()
    OR scope = 'group'
    OR auth.uid()::text = ANY(assignees::text[])
  );

-- -- 2. CALENDAR EVENTS UPDATE POLICY --------------------------------------
DROP POLICY IF EXISTS "events_update_creator" ON public.calendar_events;
DROP POLICY IF EXISTS "events_update_creator_or_shared" ON public.calendar_events;

CREATE POLICY "events_update_creator_or_shared" ON public.calendar_events
  FOR UPDATE TO authenticated
  USING (
    creator_id = auth.uid()
    OR visibility = 'shared'
  )
  WITH CHECK (
    creator_id = auth.uid()
    OR visibility = 'shared'
  );
