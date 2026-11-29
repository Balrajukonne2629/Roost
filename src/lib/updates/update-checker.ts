/**
 * Non-blocking, offline-resilient update checker.
 * 
 * Supports the 6 strict states:
 * - 'idle': Check has not been initiated.
 * - 'checking': Check is currently in flight (bounded by 3,000ms timeout).
 * - 'update-available': A trusted source explicitly confirms a newer version exists.
 * - 'up-to-date': A trusted source explicitly confirms the installed version is current.
 * - 'offline': Device/browser is offline (navigator.onLine === false).
 * - 'unavailable': No source configured, network failure, timeout, or malformed metadata.
 * 
 * Never reports 'up-to-date' unless a valid response from a trusted source verifies it.
 * Never attempts background binary installation or illegal APK side-loading.
 */

import { getAppVersion } from "../version";

export type UpdateCheckStatus =
  | "idle"
  | "checking"
  | "update-available"
  | "up-to-date"
  | "offline"
  | "unavailable";

export interface UpdateCheckResult {
  status: UpdateCheckStatus;
  currentVersion: string;
  latestVersion?: string;
  reason?: string;
}

export interface RemoteManifest {
  version: string;
  releaseNotes?: string;
  mandatory?: boolean;
}

/**
 * Basic SemVer comparator (Major.Minor.Patch)
 * Returns:
 *  1 if a > b
 * -1 if a < b
 *  0 if a === b
 */
export function compareSemver(a: string, b: string): number {
  const cleanA = a.replace(/^v/, "").trim();
  const cleanB = b.replace(/^v/, "").trim();

  const partsA = cleanA.split(".").map((p) => parseInt(p, 10) || 0);
  const partsB = cleanB.split(".").map((p) => parseInt(p, 10) || 0);

  const len = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < len; i++) {
    const numA = partsA[i] || 0;
    const numB = partsB[i] || 0;
    if (numA > numB) return 1;
    if (numA < numB) return -1;
  }
  return 0;
}

/**
 * Checks for available updates against a trusted manifest source.
 * If no source is configured (standard production state currently),
 * it returns 'unavailable' with a clear explanatory reason.
 */
export async function checkForUpdates(customManifestUrl?: string): Promise<UpdateCheckResult> {
  const currentVersion = getAppVersion();

  // 1. Check network connectivity
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return {
      status: "offline",
      currentVersion,
      reason: "Device is currently offline."
    };
  }

  // 2. Discover endpoint
  const endpoint = customManifestUrl || 
    (typeof import.meta !== "undefined" && import.meta.env
      ? (import.meta.env.VITE_UPDATE_MANIFEST_URL as string | undefined)
      : undefined);

  if (!endpoint || endpoint.trim().length === 0) {
    return {
      status: "unavailable",
      currentVersion,
      reason: "No remote update source configured."
    };
  }

  // 3. Attempt fetch with a strict 3-second timeout
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3000);

    const response = await fetch(endpoint, {
      signal: controller.signal,
      headers: { "Accept": "application/json" },
      cache: "no-cache"
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      return {
        status: "unavailable",
        currentVersion,
        reason: `Server returned HTTP ${response.status}.`
      };
    }

    const data = (await response.json()) as RemoteManifest;
    if (!data || typeof data.version !== "string" || data.version.trim().length === 0) {
      return {
        status: "unavailable",
        currentVersion,
        reason: "Invalid or malformed version manifest received."
      };
    }

    const latestVersion = data.version.trim();
    const comparison = compareSemver(latestVersion, currentVersion);

    if (comparison > 0) {
      return {
        status: "update-available",
        currentVersion,
        latestVersion,
        reason: `Version ${latestVersion} is available.`
      };
    } else {
      return {
        status: "up-to-date",
        currentVersion,
        latestVersion,
        reason: "Installed version is up to date."
      };
    }
  } catch (err: unknown) {
    const isAbort = (err as Error)?.name === "AbortError";
    return {
      status: "unavailable",
      currentVersion,
      reason: isAbort ? "Update check timed out." : "Failed to connect to update source."
    };
  }
}
