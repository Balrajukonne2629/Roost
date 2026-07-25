/**
 * Network Status Service and Hook.
 *
 * Monitors online/offline status via INetworkProvider abstractions.
 * Supports swapping web listeners for Android Capacitor Network Plugin.
 */

import { useEffect, useState } from "react";
import { type INetworkProvider, WebNetworkProvider } from "./platform-network.adapter";

type Listener = (isOnline: boolean) => void;

class NetworkStatusService {
  private provider: INetworkProvider;
  private listeners: Set<Listener> = new Set();
  private unsubProvider?: () => void;

  constructor(provider?: INetworkProvider) {
    this.provider = provider || new WebNetworkProvider();
    this.bindProvider();
  }

  public setProvider(provider: INetworkProvider): void {
    if (this.unsubProvider) {
      this.unsubProvider();
    }
    this.provider = provider;
    this.bindProvider();
    this.notify();
  }

  private bindProvider(): void {
    this.unsubProvider = this.provider.subscribe((isOnline) => {
      this.notify();
    });
  }

  private notify() {
    const status = this.isOnline;
    this.listeners.forEach((listener) => listener(status));
  }

  public get isOnline(): boolean {
    return this.provider.getIsOnline();
  }

  public get isOffline(): boolean {
    return !this.isOnline;
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

/** Singleton instance for imperative access */
export const networkStatusService = new NetworkStatusService();

/**
 * Reusable React Hook for network status monitoring.
 */
export function useNetworkStatus(): { isOnline: boolean; isOffline: boolean } {
  const [isOnline, setIsOnline] = useState<boolean>(() => networkStatusService.isOnline);

  useEffect(() => {
    const unsubscribe = networkStatusService.subscribe((status) => {
      setIsOnline(status);
    });
    return unsubscribe;
  }, []);

  return {
    isOnline,
    isOffline: !isOnline,
  };
}
