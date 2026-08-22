import { useMemo } from "react";
import { useCalendar, type CalendarEventOccurrence, eventTypeMeta } from "@/lib/calendar";
import { useAuth } from "@/lib/auth";

export interface DashboardCalendarData {
  todayEvents: CalendarEventOccurrence[];
  upcoming7dEvents: CalendarEventOccurrence[];
  upcomingDeadlines: CalendarEventOccurrence[];
  totalTodayCount: number;
  totalUpcomingCount: number;
  loading: boolean;
  getEventTypeMeta: typeof eventTypeMeta;
}

export function useDashboardCalendar(): DashboardCalendarData {
  const { events, ready, eventsInRange } = useCalendar();
  const { user } = useAuth();
  const now = Date.now();

  const { todayEvents, upcoming7dEvents, upcomingDeadlines } = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    const startOfTomorrow = new Date(startOfToday);
    startOfTomorrow.setDate(startOfTomorrow.getDate() + 1);

    const in7Days = new Date(startOfToday);
    in7Days.setDate(in7Days.getDate() + 7);
    in7Days.setHours(23, 59, 59, 999);

    // 1. Today's expanded events
    const today = eventsInRange(startOfToday, endOfToday).sort((a, b) =>
      a.starts_at.localeCompare(b.starts_at)
    );

    // 2. Upcoming next 7 days (tomorrow through next 7 days)
    const upcoming7d = eventsInRange(startOfTomorrow, in7Days).sort((a, b) =>
      a.starts_at.localeCompare(b.starts_at)
    );

    // 3. Urgent deadlines/exams across the 7-day window
    const all7d = eventsInRange(startOfToday, in7Days);
    const deadlines = all7d
      .filter(
        (e) =>
          ["exam", "assignment", "project_deadline", "placement", "hackathon"].includes(e.event_type) &&
          new Date(e.starts_at).getTime() >= now
      )
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at));

    return {
      todayEvents: today,
      upcoming7dEvents: upcoming7d,
      upcomingDeadlines: deadlines,
    };
  }, [eventsInRange, now]);

  return {
    todayEvents,
    upcoming7dEvents,
    upcomingDeadlines,
    totalTodayCount: todayEvents.length,
    totalUpcomingCount: upcoming7dEvents.length,
    loading: !ready && !!user,
    getEventTypeMeta: eventTypeMeta,
  };
}
