/**
 * Key-Value Storage Platform Abstraction.
 *
 * Provides a unified storage interface for web (localStorage),
 * Android/iOS (SQLite / MMKV / Capacitor Preferences), allowing the underlying
 * storage engine to be swapped without modifying any repositories, caches, or services.
 */

export interface IKeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  clear(): void;
}

class WebLocalStorageAdapter implements IKeyValueStorage {
  getItem(key: string): string | null {
    if (typeof window === "undefined" || !window.localStorage) return null;
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  setItem(key: string, value: string): void {
    if (typeof window === "undefined" || !window.localStorage) return;
    try {
      localStorage.setItem(key, value);
    } catch {
      // Ignore quota errors
    }
  }

  removeItem(key: string): void {
    if (typeof window === "undefined" || !window.localStorage) return;
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  }

  clear(): void {
    if (typeof window === "undefined" || !window.localStorage) return;
    try {
      localStorage.clear();
    } catch {
      // Ignore storage errors
    }
  }
}

/** Singleton Storage Adapter instance */
let currentStorageAdapter: IKeyValueStorage = new WebLocalStorageAdapter();

export function setStorageAdapter(adapter: IKeyValueStorage): void {
  currentStorageAdapter = adapter;
}

export function getStorageAdapter(): IKeyValueStorage {
  return currentStorageAdapter;
}
