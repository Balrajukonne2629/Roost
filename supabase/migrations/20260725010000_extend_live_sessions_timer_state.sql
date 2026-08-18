-- Extend live_sessions to support synchronized break duration, checkpoint milestones, and concurrency control
ALTER TABLE public.live_sessions
  ADD COLUMN IF NOT EXISTS accumulated_break_seconds integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS checkpoint_seconds integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS checkpoint_fired boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS state_version bigint NOT NULL DEFAULT 1;

COMMENT ON COLUMN public.live_sessions.accumulated_break_seconds IS 'Total break time accumulated across pauses in the active study session';
COMMENT ON COLUMN public.live_sessions.checkpoint_seconds IS 'Target focus milestone in seconds for checkpoint alarm';
COMMENT ON COLUMN public.live_sessions.checkpoint_fired IS 'Whether the target checkpoint has already fired for current session';
COMMENT ON COLUMN public.live_sessions.state_version IS 'Monotonically increasing version number for optimistic concurrency control';
