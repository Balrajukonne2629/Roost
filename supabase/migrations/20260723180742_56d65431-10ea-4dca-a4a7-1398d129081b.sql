
CREATE TABLE public.vault_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by uuid NOT NULL,
  title text NOT NULL,
  folder text NOT NULL DEFAULT 'General',
  kind text NOT NULL DEFAULT 'link',
  url text,
  storage_path text,
  mime text,
  size_bytes bigint NOT NULL DEFAULT 0,
  tags text[] NOT NULL DEFAULT '{}',
  pinned boolean NOT NULL DEFAULT false,
  favorite boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vault_items TO authenticated;
GRANT ALL ON public.vault_items TO service_role;
ALTER TABLE public.vault_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "vault readable by authenticated" ON public.vault_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "vault insert own" ON public.vault_items FOR INSERT TO authenticated WITH CHECK (auth.uid() = created_by);
CREATE POLICY "vault update own" ON public.vault_items FOR UPDATE TO authenticated USING (auth.uid() = created_by) WITH CHECK (auth.uid() = created_by);
CREATE POLICY "vault delete own" ON public.vault_items FOR DELETE TO authenticated USING (auth.uid() = created_by);
CREATE TRIGGER vault_items_touch BEFORE UPDATE ON public.vault_items FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
ALTER PUBLICATION supabase_realtime ADD TABLE public.vault_items;

CREATE POLICY "vault objects read authed" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'vault');
CREATE POLICY "vault objects upload own" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'vault' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "vault objects update own" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'vault' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "vault objects delete own" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'vault' AND auth.uid()::text = (storage.foldername(name))[1]);
