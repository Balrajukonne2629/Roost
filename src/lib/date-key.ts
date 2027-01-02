/**
 * Formats a Date as YYYY-MM-DD in the user's saved IANA timezone.
 * Single shared helper for all day-boundary calculations (R-AUTH-05).
 */
export function formatDateKeyInTimezone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date).reduce<Record<string, string>>((parts, part) => {
    parts[part.type] = part.value;
    return parts;
  }, {});
  return [parts.year, parts.month, parts.day].join("-");
}

export function goalWeek(now: Date, timeZone: string) {
  const monday = new Date(formatDateKeyInTimezone(now, timeZone) + "T00:00:00Z");
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  const start = monday.toISOString().slice(0, 10);
  monday.setUTCDate(monday.getUTCDate() + 6);
  return { start, end: monday.toISOString().slice(0, 10) };
}
