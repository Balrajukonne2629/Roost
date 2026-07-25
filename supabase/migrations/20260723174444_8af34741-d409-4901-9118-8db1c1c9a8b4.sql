
CREATE TABLE public.live_sessions (
  member_id text PRIMARY KEY,
  name text NOT NULL,
  initials text NOT NULL,
  department text NOT NULL,
  color text NOT NULL,
  status text NOT NULL DEFAULT 'offline',
  subject text NOT NULL DEFAULT '—',
  session_start timestamptz,
  break_start timestamptz,
  today_hours numeric NOT NULL DEFAULT 0,
  streak int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.live_sessions TO anon, authenticated;
GRANT ALL ON public.live_sessions TO service_role;

ALTER TABLE public.live_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "shared workspace read" ON public.live_sessions FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "shared workspace write" ON public.live_sessions FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "shared workspace update" ON public.live_sessions FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

ALTER TABLE public.live_sessions REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.live_sessions;

CREATE OR REPLACE FUNCTION public.touch_updated_at() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;
CREATE TRIGGER live_sessions_touch BEFORE UPDATE ON public.live_sessions FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

INSERT INTO public.live_sessions (member_id, name, initials, department, color, status, subject, session_start, today_hours, streak) VALUES
  ('u1', 'Aarav Sharma', 'AS', 'CSE · 6th Sem',  'oklch(0.7 0.15 250)', 'studying', 'Machine Learning',    now() - interval '47 minutes', 4.2, 12),
  ('u2', 'Diya Patel',   'DP', 'CSE · 6th Sem',  'oklch(0.72 0.15 300)', 'coding',   'DSA — Graphs',        now() - interval '82 minutes', 5.6, 21),
  ('u3', 'Rohan Iyer',   'RI', 'IT · 6th Sem',   'oklch(0.75 0.14 60)',  'break',    'Operating Systems',   now() - interval '12 minutes', 2.9, 7),
  ('u4', 'Meera Nair',   'MN', 'CSE · 6th Sem',  'oklch(0.7 0.14 180)',  'reading',  'GATE — Aptitude',     now() - interval '23 minutes', 3.1, 9),
  ('u5', 'Kabir Rao',    'KR', 'ECE · 6th Sem',  'oklch(0.65 0.05 250)', 'offline',  '—',                   NULL, 1.4, 3);
