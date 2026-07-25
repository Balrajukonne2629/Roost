-- =========================
-- projects table migration
-- =========================
CREATE TABLE public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  notes text,
  due_date timestamptz,
  members text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.projects TO authenticated;
GRANT ALL ON public.projects TO service_role;

ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;

CREATE POLICY "projects readable by authenticated" ON public.projects
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "authenticated create project" ON public.projects
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = created_by);

CREATE POLICY "creator or members update project" ON public.projects
  FOR UPDATE TO authenticated USING (true);

CREATE POLICY "creator deletes project" ON public.projects
  FOR DELETE TO authenticated USING (auth.uid() = created_by);

CREATE TRIGGER projects_updated_at BEFORE UPDATE ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER PUBLICATION supabase_realtime ADD TABLE public.projects;
