export async function collectPages<T>(read: (from: number, to: number) => Promise<T[]>) {
  const result: T[] = [];
  const size = 500;
  for (;;) {
    const page = await read(result.length, result.length + size - 1);
    result.push(...page);
    if (page.length < size) return result;
  }
}

export function getNextCursor<T>(
  page: readonly T[],
  pageSize: number,
  getKey: (row: T) => string
): string | undefined {
  if (page.length < pageSize) return undefined;
  return getKey(page[page.length - 1]);
}

export function flattenPages<T extends { id: string }>(
  pages: readonly (readonly T[])[] | undefined
): T[] {
  if (!pages) return [];
  const seen = new Set<string>();
  const out: T[] = [];
  for (const page of pages) {
    for (const row of page) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      out.push(row);
    }
  }
  return out;
}

export function flattenChronologicalPages<T extends { id: string }>(
  pages: readonly (readonly T[])[] | undefined
): T[] {
  if (!pages) return [];
  const seen = new Set<string>();
  const out: T[] = [];
  for (let i = pages.length - 1; i >= 0; i--) {
    const page = pages[i];
    for (let j = page.length - 1; j >= 0; j--) {
      const row = page[j];
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      out.push(row);
    }
  }
  return out;
}

export function defaultCalendarWindow(now = new Date()): { start: Date; end: Date } {
  const start = new Date(now);
  start.setUTCDate(start.getUTCDate() - 7);
  const end = new Date(now);
  end.setUTCDate(end.getUTCDate() + 30);
  return { start, end };
}
