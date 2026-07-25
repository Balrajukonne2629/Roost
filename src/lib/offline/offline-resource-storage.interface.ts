/**
 * Offline Resource Storage Adapter Interface.
 *
 * Defines the contract for persisting downloaded Vault Resources locally.
 * Abstracted so the backend can later be swapped from LocalStorage to IndexedDB/SQLite
 * without changing UI or Manager code.
 */

import type { VaultItem } from "@/lib/vault";

export interface DownloadedResource {
  id: string;
  metadata: VaultItem;
  contentData: string | null;
  downloadedAt: string;
  version: string;
}

export interface IOfflineResourceStorageAdapter {
  save(resource: DownloadedResource): Promise<void>;
  get(id: string): Promise<DownloadedResource | null>;
  getAll(): Promise<DownloadedResource[]>;
  remove(id: string): Promise<void>;
  has(id: string): Promise<boolean>;
}

const STORAGE_KEY = "roost_vault_offline_items";

/**
 * LocalStorage implementation of IOfflineResourceStorageAdapter.
 */
export class LocalStorageOfflineResourceAdapter implements IOfflineResourceStorageAdapter {
  private cache: Map<string, DownloadedResource> = new Map();

  constructor() {
    this.loadFromStorage();
  }

  private loadFromStorage(): void {
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const items: DownloadedResource[] = JSON.parse(raw);
        items.forEach((item) => this.cache.set(item.id, item));
      }
    } catch {
      this.cache.clear();
    }
  }

  private saveToStorage(): void {
    if (typeof window === "undefined") return;
    try {
      const items = Array.from(this.cache.values());
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore quota errors
    }
  }

  async save(resource: DownloadedResource): Promise<void> {
    this.cache.set(resource.id, resource);
    this.saveToStorage();
  }

  async get(id: string): Promise<DownloadedResource | null> {
    return this.cache.get(id) ?? null;
  }

  async getAll(): Promise<DownloadedResource[]> {
    return Array.from(this.cache.values());
  }

  async remove(id: string): Promise<void> {
    this.cache.delete(id);
    this.saveToStorage();
  }

  async has(id: string): Promise<boolean> {
    return this.cache.has(id);
  }
}
