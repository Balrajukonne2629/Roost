
CREATE TABLE IF NOT EXISTS public.announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT,
  pinned BOOLEAN NOT NULL DEFAULT false,
  due_date TIMESTAMPTZ,
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.announcements TO authenticated;
GRANT ALL ON public.announcements TO service_role;

ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;

CREATE POLICY "announcements readable by authenticated"
  ON public.announcements FOR SELECT TO authenticated USING (true);

CREATE POLICY "any member can create announcements"
  ON public.announcements FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = created_by);

CREATE POLICY "creator can update own announcement"
  ON public.announcements FOR UPDATE TO authenticated
  USING (auth.uid() = created_by) WITH CHECK (auth.uid() = created_by);

CREATE POLICY "creator can delete own announcement"
  ON public.announcements FOR DELETE TO authenticated
  USING (auth.uid() = created_by);

CREATE TRIGGER trg_announcements_updated_at
  BEFORE UPDATE ON public.announcements
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER PUBLICATION supabase_realtime ADD TABLE public.announcements;

-- Storage policies for the (private) announcements bucket
DROP POLICY IF EXISTS "announcements auth read" ON storage.objects;
CREATE POLICY "announcements auth read" ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'announcements');

DROP POLICY IF EXISTS "announcements auth upload" ON storage.objects;
CREATE POLICY "announcements auth upload" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'announcements');

DROP POLICY IF EXISTS "announcements owner delete" ON storage.objects;
CREATE POLICY "announcements owner delete" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'announcements' AND owner = auth.uid());
