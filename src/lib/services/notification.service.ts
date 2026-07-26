/**
 * Notification Service & React Hook.
 *
 * Provides central tracking for workspace notifications, unread counts,
 * realtime delivery, and persistent local caching.
 *
 * Creation & Persistence: Handled strictly by NotificationService & NotificationRepository.
 * Channel Delivery: Handled by NotificationDeliveryService.
 */

import { useEffect, useState } from "react";
import { notificationRepository, type NotificationItem, type NotificationInsert } from "@/lib/repositories/notification.repository";
import { networkStatusService } from "@/lib/offline/use-network-status";
import { offlineNotificationCache } from "@/lib/offline/offline-notification-cache";
import { notificationDeliveryService } from "./notification-delivery.service";

export class NotificationService {
  private notifications: NotificationItem[] = [];
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.init();
    if (typeof window !== "undefined") {
      networkStatusService.subscribe(() => this.refresh());
    }
  }

  private async init() {
    const items = await notificationRepository.getAll();
    this.notifications = items;
    this.notify();
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    this.listeners.forEach((fn) => fn());
  }

  public async refresh(): Promise<void> {
    const items = await notificationRepository.getAll();
    this.notifications = items;
    this.notify();
  }

  public getNotifications(): NotificationItem[] {
    if (!networkStatusService.isOnline) {
      return offlineNotificationCache.getNotifications(300);
    }
    return this.notifications.length > 0 ? this.notifications : offlineNotificationCache.getNotifications(300);
  }

  public getUnreadCount(): number {
    return this.getNotifications().filter((n) => !n.read).length;
  }

  public async markAsRead(id: string): Promise<void> {
    await notificationRepository.markAsRead(id);
    this.notifications = this.notifications.map((n) => (n.id === id ? { ...n, read: true } : n));
    this.notify();
  }

  public async markAllAsRead(): Promise<void> {
    await notificationRepository.markAllAsRead();
    this.notifications = this.notifications.map((n) => ({ ...n, read: true }));
    this.notify();
  }

  public async deleteNotification(id: string): Promise<void> {
    await notificationRepository.delete(id);
    this.notifications = this.notifications.filter((n) => n.id !== id);
    this.notify();
  }

  public handleNewNotification(newNotif: NotificationItem): void {
    if (this.notifications.some((n) => n.id === newNotif.id)) return;
    this.notifications = [newNotif, ...this.notifications];
    this.notify();
    // Forward to Delivery Subsystem for cross-platform delivery
    notificationDeliveryService.deliver(newNotif);
  }

  /**
   * Single Gateway to dispatch, persist, and deliver a workspace notification.
   */
  public async dispatchNotification(insert: NotificationInsert): Promise<NotificationItem> {
    // Sanitize title and description to prevent token leakage or long payload attacks
    const sanitizedInsert: NotificationInsert = {
      ...insert,
      title: (insert.title || "Notification")
        .replace(/bearer\s+[a-zA-Z0-9\._\-]+/gi, "[REDACTED_TOKEN]")
        .slice(0, 100),
      description: (insert.description || "")
        .replace(/bearer\s+[a-zA-Z0-9\._\-]+/gi, "[REDACTED_TOKEN]")
        .slice(0, 250),
    };

    const created = await notificationRepository.create(sanitizedInsert);
    this.handleNewNotification(created);
    return created;
  }
}

/** Singleton Notification Service instance */
export const notificationService = new NotificationService();

/**
 * Reusable React Hook to consume Notification Center state and unread count.
 */
export function useNotifications(): {
  notifications: NotificationItem[];
  unreadCount: number;
  isOnline: boolean;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  deleteNotification: (id: string) => Promise<void>;
  dispatchNotification: (insert: NotificationInsert) => Promise<NotificationItem>;
  refresh: () => Promise<void>;
} {
  const [notifications, setNotifications] = useState<NotificationItem[]>(() => notificationService.getNotifications());
  const [isOnline, setIsOnline] = useState(() => networkStatusService.isOnline);

  useEffect(() => {
    const update = () => {
      setNotifications(notificationService.getNotifications());
      setIsOnline(networkStatusService.isOnline);
    };

    update();
    const unsubService = notificationService.subscribe(update);
    const unsubRealtime = notificationRepository.subscribeRealtime((newNotif) => {
      notificationService.handleNewNotification(newNotif);
    });

    return () => {
      unsubService();
      unsubRealtime();
    };
  }, []);

  const unreadCount = notifications.filter((n) => !n.read).length;

  return {
    notifications,
    unreadCount,
    isOnline,
    markAsRead: (id) => notificationService.markAsRead(id),
    markAllAsRead: () => notificationService.markAllAsRead(),
    deleteNotification: (id) => notificationService.deleteNotification(id),
    dispatchNotification: (insert) => notificationService.dispatchNotification(insert),
    refresh: () => notificationService.refresh(),
  };
}
