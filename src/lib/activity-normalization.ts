export function cleanActivityDisplayName(name?: string | null): string {
  if (!name || typeof name !== "string") return "";
  return name.trim().replace(/\s+/g, " ");
}

export function normalizeActivityKey(name?: string | null): string {
  return cleanActivityDisplayName(name).toLowerCase();
}

export function isEquivalentActivity(a?: string | null, b?: string | null): boolean {
  const keyA = normalizeActivityKey(a);
  const keyB = normalizeActivityKey(b);
  return Boolean(keyA && keyB && keyA === keyB);
}
