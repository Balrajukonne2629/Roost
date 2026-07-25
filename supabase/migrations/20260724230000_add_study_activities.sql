-- Study activities: per-user named activities reused across sessions
CREATE TABLE public.study_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  last_used_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.study_activities TO authenticated;
GRANT ALL ON public.study_activities TO service_role;
ALTER TABLE public.study_activities ENABLE ROW LEVEL SECURITY;

CREATE POLICY "study_activities own" ON public.study_activities
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE INDEX study_activities_user_last_used ON public.study_activities(user_id, last_used_at DESC);

-- Link sessions to activities (nullable — existing sessions unaffected)
ALTER TABLE public.study_sessions ADD COLUMN IF NOT EXISTS activity_id uuid REFERENCES public.study_activities(id) ON DELETE SET NULL;
