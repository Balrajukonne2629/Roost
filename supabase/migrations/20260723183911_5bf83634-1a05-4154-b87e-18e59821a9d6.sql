
-- TODOS ----------------------------------------------------------------
CREATE TABLE public.todos (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  creator_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scope TEXT NOT NULL CHECK (scope IN ('personal','group')),
  title TEXT NOT NULL,
  notes TEXT,
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high')),
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','in_progress','done')),
  progress INT NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  due_date TIMESTAMPTZ,
  position INT NOT NULL DEFAULT 0,
  assignees UUID[] NOT NULL DEFAULT '{}',
  subtasks JSONB NOT NULL DEFAULT '[]'::jsonb,
  comments JSONB NOT NULL DEFAULT '[]'::jsonb,
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.todos TO authenticated;
GRANT ALL ON public.todos TO service_role;

ALTER TABLE public.todos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "todos_select" ON public.todos FOR SELECT TO authenticated
  USING (scope = 'group' OR creator_id = auth.uid());
CREATE POLICY "todos_insert" ON public.todos FOR INSERT TO authenticated
  WITH CHECK (creator_id = auth.uid());
CREATE POLICY "todos_update_creator" ON public.todos FOR UPDATE TO authenticated
  USING (creator_id = auth.uid()) WITH CHECK (creator_id = auth.uid());
CREATE POLICY "todos_delete_creator" ON public.todos FOR DELETE TO authenticated
  USING (creator_id = auth.uid());

CREATE TRIGGER todos_touch BEFORE UPDATE ON public.todos
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER PUBLICATION supabase_realtime ADD TABLE public.todos;
ALTER TABLE public.todos REPLICA IDENTITY FULL;

-- CALENDAR EVENTS ------------------------------------------------------
CREATE TABLE public.calendar_events (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  creator_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  event_type TEXT NOT NULL DEFAULT 'personal'
    CHECK (event_type IN ('exam','assignment','study','project_deadline','placement','hackathon','meeting','personal')),
  subject TEXT,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ,
  color TEXT NOT NULL DEFAULT '#3b82f6',
  location TEXT,
  reminder_minutes INT,
  visibility TEXT NOT NULL DEFAULT 'shared' CHECK (visibility IN ('private','shared')),
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.calendar_events TO authenticated;
GRANT ALL ON public.calendar_events TO service_role;

ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "events_select" ON public.calendar_events FOR SELECT TO authenticated
  USING (visibility = 'shared' OR creator_id = auth.uid());
CREATE POLICY "events_insert" ON public.calendar_events FOR INSERT TO authenticated
  WITH CHECK (creator_id = auth.uid());
CREATE POLICY "events_update_creator" ON public.calendar_events FOR UPDATE TO authenticated
  USING (creator_id = auth.uid()) WITH CHECK (creator_id = auth.uid());
CREATE POLICY "events_delete_creator" ON public.calendar_events FOR DELETE TO authenticated
  USING (creator_id = auth.uid());

CREATE TRIGGER calendar_events_touch BEFORE UPDATE ON public.calendar_events
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE INDEX calendar_events_starts_at_idx ON public.calendar_events(starts_at);
CREATE INDEX todos_scope_idx ON public.todos(scope, position);

ALTER PUBLICATION supabase_realtime ADD TABLE public.calendar_events;
ALTER TABLE public.calendar_events REPLICA IDENTITY FULL;
