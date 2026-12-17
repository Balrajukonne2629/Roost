export interface CsvSessionRow {
  subject: string;
  started_at: string;
  ended_at: string;
  focus_seconds: number;
  break_seconds: number;
  break_count: number;
  notes: string | null;
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function buildSessionsCsv(rows: CsvSessionRow[]): string {
  const header = ["subject", "started_at", "ended_at", "focus_seconds", "break_seconds", "break_count", "notes"];
  const lines = [header.join(",")];
  for (const r of rows) {
    lines.push(
      [
        escapeCsvCell(r.subject),
        escapeCsvCell(r.started_at),
        escapeCsvCell(r.ended_at),
        String(r.focus_seconds),
        String(r.break_seconds),
        String(r.break_count),
        escapeCsvCell(r.notes ?? ""),
      ].join(",")
    );
  }
  return lines.join("\n");
}
