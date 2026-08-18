-- Secure projects table UPDATE policy: restrict to creator or listed members
DROP POLICY IF EXISTS "creator or members update project" ON public.projects;

CREATE POLICY "creator or members update project" ON public.projects
  FOR UPDATE TO authenticated
  USING (
    auth.uid() = created_by
    OR auth.uid()::text = ANY(members)
  )
  WITH CHECK (
    auth.uid() = created_by
    OR auth.uid()::text = ANY(members)
  );
