/**
 * Formats a Date as YYYY-MM-DD in the user's saved IANA timezone.
 * Single shared helper for all day-boundary calculations (R-AUTH-05).
 */
export function formatDateKeyInTimezone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}
