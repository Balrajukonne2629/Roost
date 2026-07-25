/**
 * Network Provider Platform Abstraction.
 *
 * Provides a unified network status monitoring interface for web (window events)
 * and Android Capacitor (@capacitor/network), allowing the underlying network listener
 * to be swapped without modifying any business logic or SyncEngine.
 */

export interface INetworkProvider {
  getIsOnline(): boolean;
  subscribe(listener: (isOnline: boolean) => void): () => void;
}

export class WebNetworkProvider implements INetworkProvider {
  private listeners: Set<(isOnline: boolean) => void> = new Set();

  constructor() {
    if (typeof window !== "undefined") {
      window.addEventListener("online", this.handleOnline);
      window.addEventListener("offline", this.handleOffline);
    }
  }

  private handleOnline = () => {
    this.notify(true);
  };

  private handleOffline = () => {
    this.notify(false);
  };

  private notify(isOnline: boolean) {
    this.listeners.forEach((listener) => listener(isOnline));
  }

  getIsOnline(): boolean {
    return typeof window !== "undefined" ? window.navigator.onLine : true;
  }

  subscribe(listener: (isOnline: boolean) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
