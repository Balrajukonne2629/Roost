import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { defaultCalendarWindow } from "@/lib/pagination";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";

export function useCalendar(
  teamId: string | undefined,
  userId: string | undefined,
  window?: { start: Date; end: Date }
) {
  const qc = useQueryClient();
  const enabled = isSupabaseConfigured() && Boolean(teamId) && Boolean(userId);
  const { startIso, endIso } = useMemo(() => {
    const w = window ?? defaultCalendarWindow();
    return { startIso: w.start.toISOString(), endIso: w.end.toISOString() };
  }, [window]);

  const query = useQuery({
    queryKey: ["calendar-events", teamId, userId, startIso, endIso],
    enabled,
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("calendar_events")
        .select("*")
        .eq("team_id", teamId!)
        .or(
          `and(starts_at.gte.${startIso},starts_at.lte.${endIso}),and(recurrence_rule.not.is.null,starts_at.lte.${endIso})`
        )
        .order("starts_at", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const createEvent = useMutation({
    mutationFn: async (input: {
      title: string;
      visibility: "personal" | "team";
      eventType: string;
      startsAt: string;
      endsAt?: string | null;
      location?: string | null;
      reminderMinutes?: number | null;
      recurrenceRule?: "daily" | "weekdays" | "weekly" | "monthly" | "yearly" | null;
    }) => {
      if (!teamId || !userId) throw new Error("Team and user required");
      const { data, error } = await getSupabase()
        .from("calendar_events")
        .insert({
          team_id: teamId,
          creator_id: userId,
          visibility: input.visibility,
          title: input.title.trim(),
          event_type: input.eventType,
          starts_at: new Date(input.startsAt).toISOString(),
          ends_at: input.endsAt ? new Date(input.endsAt).toISOString() : null,
          location: input.location?.trim() || null,
          reminder_minutes: input.reminderMinutes ?? 10,
          recurrence_rule: input.recurrenceRule ?? null,
        })
        .select("*");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Event insert affected 0 rows");
      return data[0];
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["calendar-events", teamId] }),
  });

  const skipOccurrence = useMutation({
    mutationFn: async ({ eventId, dateKey }: { eventId: string; dateKey: string }) => {
      const existing = query.data?.find((e) => e.id === eventId);
      const next = [...new Set([...(existing?.recurrence_exceptions ?? []), dateKey])];
      const { data, error } = await getSupabase()
        .from("calendar_events")
        .update({ recurrence_exceptions: next })
        .eq("id", eventId)
        .select("*");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Occurrence skip affected 0 rows");
      return data[0];
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["calendar-events", teamId] }),
  });

  const deleteEvent = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await getSupabase()
        .from("calendar_events")
        .delete()
        .eq("id", id)
        .select("id");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Event delete affected 0 rows");
      return data[0];
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["calendar-events", teamId] }),
  });

  return {
    events: query.data ?? [],
    isLoading: query.isLoading,
    createEvent: createEvent.mutateAsync,
    skipOccurrence: skipOccurrence.mutateAsync,
    deleteEvent: deleteEvent.mutateAsync,
  };
}
