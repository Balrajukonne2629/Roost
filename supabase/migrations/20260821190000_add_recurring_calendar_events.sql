-- ============================================================
-- Roost Calendar — Recurring Events Additive Schema Migration
-- Adds recurrence metadata to calendar_events table.
-- All columns are nullable or have safe defaults to preserve backward compatibility.
-- ============================================================

ALTER TABLE public.calendar_events
  ADD COLUMN IF NOT EXISTS recurrence_rule TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS recurrence_interval INT DEFAULT 1,
  ADD COLUMN IF NOT EXISTS recurrence_days TEXT[] DEFAULT '{}'::TEXT[],
  ADD COLUMN IF NOT EXISTS recurrence_end_date TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS recurrence_count INT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS recurrence_exceptions TEXT[] DEFAULT '{}'::TEXT[];

-- Create an index to quickly filter recurring vs one-time events if needed
CREATE INDEX IF NOT EXISTS calendar_events_recurrence_rule_idx
  ON public.calendar_events (recurrence_rule)
  WHERE recurrence_rule IS NOT NULL;
