/**
 * Roost Device Identity Service
 *
 * Provides a stable, privacy-preserving device identifier per installation
 * to distinguish multi-device actions (Android, Desktop, Web) without creating
 * duplicate accounts.
 */

import { getStorageAdapter } from "./platform-storage.adapter";
import { getAppVersion } from "../version";

export type DevicePlatform = "android" | "desktop" | "web" | "unknown";

export interface DeviceMetadata {
  deviceId: string;
  platform: DevicePlatform;
  appVersion: string;
  createdAt: string;
}

const DEVICE_ID_KEY = "roost_device_id";
const DEVICE_META_KEY = "roost_device_metadata";

export function getDeviceId(): string {
  const storage = getStorageAdapter();
  let deviceId = storage.getItem(DEVICE_ID_KEY);

  if (!deviceId) {
    deviceId = typeof crypto !== "undefined" && crypto.randomUUID
      ? `dev_${crypto.randomUUID()}`
      : `dev_${Date.now()}_${Math.random().toString(36).substr(2, 8)}`;

    storage.setItem(DEVICE_ID_KEY, deviceId);
  }

  return deviceId;
}

export function detectDevicePlatform(): DevicePlatform {
  if (typeof window === "undefined") return "unknown";

  // Check Capacitor native flag
  const isCapacitor = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();
  if (isCapacitor) {
    return "android";
  }

  // Check Tauri / Electron desktop indicators
  const isTauri = Boolean((window as unknown as { __TAURI__?: unknown }).__TAURI__);
  const isElectron = Boolean(navigator.userAgent && navigator.userAgent.includes("Electron"));
  if (isTauri || isElectron) {
    return "desktop";
  }

  return "web";
}

export function getDeviceMetadata(): DeviceMetadata {
  const storage = getStorageAdapter();
  const raw = storage.getItem(DEVICE_META_KEY);

  if (raw) {
    try {
      return JSON.parse(raw);
    } catch {}
  }

  const meta: DeviceMetadata = {
    deviceId: getDeviceId(),
    platform: detectDevicePlatform(),
    appVersion: getAppVersion(),
    createdAt: new Date().toISOString(),
  };

  try {
    storage.setItem(DEVICE_META_KEY, JSON.stringify(meta));
  } catch {}

  return meta;
}
