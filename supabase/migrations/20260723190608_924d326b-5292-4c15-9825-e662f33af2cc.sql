
-- Fix chat_messages update privilege escalation: restrict updates to sender only.
DROP POLICY IF EXISTS "chat_messages update own or pin" ON public.chat_messages;
CREATE POLICY "chat_messages update own"
  ON public.chat_messages FOR UPDATE TO authenticated
  USING (auth.uid() = sender_id) WITH CHECK (auth.uid() = sender_id);

-- Team-wide pinning via a security-definer RPC (any workspace member may pin).
CREATE OR REPLACE FUNCTION public.toggle_chat_pin(_message_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_val boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  UPDATE public.chat_messages
     SET pinned = NOT COALESCE(pinned, false)
   WHERE id = _message_id
  RETURNING pinned INTO new_val;
  RETURN new_val;
END;
$$;
REVOKE ALL ON FUNCTION public.toggle_chat_pin(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.toggle_chat_pin(uuid) TO authenticated;

-- chat_reads: add explicit SELECT policy so all workspace members see each
-- other's read receipts (needed for delivered/read indicators). Writes stay owner-scoped.
DROP POLICY IF EXISTS "chat_reads own row" ON public.chat_reads;
CREATE POLICY "chat_reads select all authenticated"
  ON public.chat_reads FOR SELECT TO authenticated USING (true);
CREATE POLICY "chat_reads insert own"
  ON public.chat_reads FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "chat_reads update own"
  ON public.chat_reads FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "chat_reads delete own"
  ON public.chat_reads FOR DELETE TO authenticated USING (auth.uid() = user_id);
