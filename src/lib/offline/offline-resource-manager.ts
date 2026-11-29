/**
 * Offline Resource Manager.
 *
 * Manages downloading, status tracking, version checking, and offline retrieval
 * for Knowledge Vault resources without any UI logic.
 */

import type { VaultItem } from "@/lib/vault";
import {
  LocalStorageOfflineResourceAdapter,
  type DownloadedResource,
  type IOfflineResourceStorageAdapter,
} from "./offline-resource-storage.interface";

export type ResourceOfflineState =
  "cloud_only" | "downloading" | "available_offline" | "update_available";

type ResourceListener = () => void;

export class OfflineResourceManager {
  private storage: IOfflineResourceStorageAdapter;
  private downloadingIds: Set<string> = new Set();
  private downloadedCache: Map<string, DownloadedResource> = new Map();
  private listeners: Set<ResourceListener> = new Set();

  constructor(storage?: IOfflineResourceStorageAdapter) {
    this.storage = storage || new LocalStorageOfflineResourceAdapter();
    this.init();
  }

  private async init() {
    const items = await this.storage.getAll();
    items.forEach((item) => this.downloadedCache.set(item.id, item));
    this.notify();
  }

  public setStorageAdapter(storage: IOfflineResourceStorageAdapter) {
    this.storage = storage;
    this.init();
  }

  public subscribe(listener: ResourceListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    this.listeners.forEach((fn) => fn());
  }

  public isDownloaded(id: string): boolean {
    return this.downloadedCache.has(id);
  }

  public getLocalResource(id: string): DownloadedResource | null {
    return this.downloadedCache.get(id) ?? null;
  }

  public getDownloadedResources(): DownloadedResource[] {
    return Array.from(this.downloadedCache.values());
  }

  public getOfflineState(item: VaultItem): ResourceOfflineState {
    if (this.downloadingIds.has(item.id)) {
      return "downloading";
    }

    const local = this.downloadedCache.get(item.id);
    if (!local) {
      return "cloud_only";
    }

    // Check if remote version is newer than downloaded version
    if (item.updated_at && local.version && new Date(item.updated_at) > new Date(local.version)) {
      return "update_available";
    }

    return "available_offline";
  }

  /**
   * Downloads a resource metadata and file/URL content for offline use.
   */
  public async downloadResource(
    item: VaultItem,
    fetchContentFn?: (item: VaultItem) => Promise<string | null>,
  ): Promise<void> {
    if (this.downloadingIds.has(item.id)) return;

    this.downloadingIds.add(item.id);
    this.notify();

    try {
      let contentData: string | null = item.url ?? null;

      if (fetchContentFn) {
        contentData = await fetchContentFn(item);
      } else if (item.kind === "file" && item.storage_path) {
        // Fallback placeholder content identifier
        contentData = item.url || item.storage_path;
      }

      const downloadedItem: DownloadedResource = {
        id: item.id,
        metadata: item,
        contentData,
        downloadedAt: new Date().toISOString(),
        version: item.updated_at || new Date().toISOString(),
      };

      await this.storage.save(downloadedItem);
      this.downloadedCache.set(item.id, downloadedItem);
    } finally {
      this.downloadingIds.delete(item.id);
      this.notify();
    }
  }

  /**
   * Removes a downloaded resource from local storage.
   */
  public async removeDownload(id: string): Promise<void> {
    await this.storage.remove(id);
    this.downloadedCache.delete(id);
    this.notify();
  }

  /**
   * Removes all downloaded resources from local storage and in-memory cache.
   */
  public async clearAllDownloads(): Promise<void> {
    const ids = Array.from(this.downloadedCache.keys());
    for (const id of ids) {
      await this.storage.remove(id);
    }
    this.downloadedCache.clear();
    this.notify();
  }

  /**
   * Compares remote items against local copies and returns IDs with pending updates.
   */
  public async checkForUpdates(remoteItems: VaultItem[]): Promise<string[]> {
    const updatedIds: string[] = [];
    for (const item of remoteItems) {
      const local = this.downloadedCache.get(item.id);
      if (local && item.updated_at && local.version) {
        if (new Date(item.updated_at) > new Date(local.version)) {
          updatedIds.push(item.id);
        }
      }
    }
    return updatedIds;
  }
}

/** Singleton Offline Resource Manager instance */
export const offlineResourceManager = new OfflineResourceManager();
