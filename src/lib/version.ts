/**
 * Canonical Application Version & Metadata Module
 * 
 * Source of truth:
 * Primary: Injected at build time by Vite (vite.config.ts) from package.json version via `import.meta.env.VITE_APP_VERSION`.
 * Fallback: Documented constant matching package.json for environments where Vite env transformation
 * is unavailable (e.g. Node.js unit tests or raw SSR without bundler define replacement).
 */

export const FALLBACK_APP_VERSION = "5.0.0";

export function getAppVersion(): string {
  try {
    const injected = typeof import.meta !== "undefined" && import.meta.env
      ? (import.meta.env.VITE_APP_VERSION as string | undefined)
      : undefined;

    if (typeof injected === "string" && injected.trim().length > 0) {
      return injected.trim();
    }
  } catch {
    // Silently fall back if import.meta is not accessible in execution context
  }

  return FALLBACK_APP_VERSION;
}

export interface ReleaseNote {
  version: string;
  title: string;
  highlights: string[];
}

/**
 * Embedded offline-accessible changelog verified against Git commit history.
 * No speculative features, unverified dates, or future commitments.
 */
export const EMBEDDED_CHANGELOG: ReleaseNote[] = [
  {
    version: "5.0.0",
    title: "Product Experience Consolidation & Hardened Lifecycle",
    highlights: [
      "Unified Work Hub consolidating Tasks and Projects navigation",
      "Consolidated Team Hub with Presence and Activity streams",
      "Offline Vault resource downloads and unified storage management",
      "Hardened Study Session lifecycle with 6-hour safety cap and recovery",
      "Optimized offline sync engine and client-side project fallback cache"
    ]
  },
  {
    version: "4.2.0",
    title: "Study Checkpoints & Dashboard Widgets",
    highlights: [
      "Dashboard widget rebuilds and calendar custom repeat",
      "Study timer JWT-expiry auto-refresh and session tracking",
      "Hive analytics layer integration",
      "Database RLS policy hardening"
    ]
  }
];
