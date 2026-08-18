/**
 * Centralized Activity & Subject Identity Normalization Subsystem.
 *
 * Single source of truth for normalizing, matching, grouping, and resolving
 * study activity display names and stable identity keys across Roost.
 */

/**
 * Trims leading/trailing whitespace and collapses internal repeated whitespace.
 * Example: "  Machine   Learning  " → "Machine Learning"
 */
export function cleanActivityDisplayName(name?: string | null): string {
  if (!name || typeof name !== "string") return "";
  return name.trim().replace(/\s+/g, " ");
}

/**
 * Generates a stable, case-insensitive, whitespace-collapsed identity key.
 * Used for matching, deduplication, search, and grouping in analytics.
 * Example: "  FLAT " → "flat", "Machine   Learning" → "machine learning"
 */
export function normalizeActivityKey(name?: string | null): string {
  const cleaned = cleanActivityDisplayName(name);
  return cleaned.toLowerCase();
}

/**
 * Determines the canonical display name for a session or activity entity.
 * Priority order:
 * 1. Linked study_activities.name (cleaned)
 * 2. Stored session subject (cleaned, if not "—")
 * 3. Fallback to "Untagged"
 */
export function getCanonicalActivityName(s?: {
  subject?: string | null;
  study_activities?: { name: string } | null;
} | null): string {
  if (!s) return "Untagged";

  if (s.study_activities?.name) {
    const cleaned = cleanActivityDisplayName(s.study_activities.name);
    if (cleaned) return cleaned;
  }

  if (s.subject) {
    const cleaned = cleanActivityDisplayName(s.subject);
    if (cleaned && cleaned !== "—") return cleaned;
  }

  return "Untagged";
}

/**
 * Compares two activity names for case-insensitive and whitespace-insensitive equality.
 * Returns true if both normalize to the exact same key.
 */
export function isEquivalentActivity(a?: string | null, b?: string | null): boolean {
  const keyA = normalizeActivityKey(a);
  const keyB = normalizeActivityKey(b);
  if (!keyA || !keyB) return false;
  return keyA === keyB;
}
