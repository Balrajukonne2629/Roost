/**
 * Dedicated Notification Repository.
 *
 * Single point of access for user notifications in Supabase and local cache.
 * Exposes realtime subscription hooks for instant notification delivery.
 */

import { supabase } from "@/integrations/supabase/client";
import type { IBaseRepository, IDataAdapter, QueryOptions } from "@/lib/offline/storage-adapter.interface";
import { networkStatusService } from "@/lib/offline/use-network-status";
import { offlineNotificationCache } from "@/lib/offline/offline-notification-cache";

export type NotificationType =
  | "task_assigned"
  | "task_due_soon"
  | "task_completed"
  | "study_session_reminder"
  | "study_goal_achieved"
  | "calendar_event_reminder"
  | "calendar_event_updated"
  | "resource_uploaded"
  | "resource_updated"
  | "team_member_joined"
  | "team_member_left"
  | "workspace_announcement"
  | "system_notification"
  | string;

export interface NotificationItem {
  id: string;
  type: NotificationType;
  title: string;
  description: string;
  user_id: string;
  read: boolean;
  entity_type?: string | null;
  entity_id?: string | null;
  created_at: string;
}

export type NotificationInsert = Omit<NotificationItem, "id" | "created_at" | "read"> & {
  id?: string;
  created_at?: string;
  read?: boolean;
};

class DefaultNotificationAdapter implements IDataAdapter<NotificationItem> {
  private tableName = "notifications";

  private isTableMissingError(error: any): boolean {
    return error && (error.code === "PGRST116" || error.code === "42P01" || error.message?.includes("does not exist") || error.status === 404);
  }

  async getAll(options?: QueryOptions): Promise<NotificationItem[]> {
    const limit = options?.limit ?? 100;
    const offset = options?.offset ?? 0;

    try {
      const { data, error } = await (supabase.from as any)(this.tableName)
        .select("*")
        .order("created_at", { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) {
        if (this.isTableMissingError(error)) {
          console.warn("Supabase 'notifications' table not found. Falling back to offline/empty state.");
          return [];
        }
        throw error;
      }
      return (data ?? []) as NotificationItem[];
    } catch (e: any) {
      if (this.isTableMissingError(e)) {
        return [];
      }
      throw e;
    }
  }

  async getById(id: string): Promise<NotificationItem | null> {
    try {
      const { data, error } = await (supabase.from as any)(this.tableName)
        .select("*")
        .eq("id", id)
        .maybeSingle();

      if (error) {
        if (this.isTableMissingError(error)) {
          return null;
        }
        throw error;
      }
      return (data as NotificationItem) ?? null;
    } catch (e: any) {
      if (this.isTableMissingError(e)) {
        return null;
      }
      throw e;
    }
  }

  async create(item: Partial<NotificationItem>): Promise<NotificationItem> {
    try {
      const { data, error } = await (supabase.from as any)(this.tableName)
        .insert([item])
        .select()
        .single();

      if (error) {
        if (this.isTableMissingError(error)) {
          return item as NotificationItem;
        }
        throw error;
      }
      return data as NotificationItem;
    } catch (e: any) {
      if (this.isTableMissingError(e)) {
        return item as NotificationItem;
      }
      throw e;
    }
  }

  async update(id: string, item: Partial<NotificationItem>): Promise<NotificationItem> {
    try {
      const { data, error } = await (supabase.from as any)(this.tableName)
        .update(item)
        .eq("id", id)
        .select()
        .single();

      if (error) {
        if (this.isTableMissingError(error)) {
          return { id, ...item } as NotificationItem;
        }
        throw error;
      }
      return data as NotificationItem;
    } catch (e: any) {
      if (this.isTableMissingError(e)) {
        return { id, ...item } as NotificationItem;
      }
      throw e;
    }
  }

  async delete(id: string): Promise<boolean> {
    try {
      const { error } = await (supabase.from as any)(this.tableName)
        .delete()
        .eq("id", id);

      if (error) {
        if (this.isTableMissingError(error)) {
          return true;
        }
        throw error;
      }
      return true;
    } catch (e: any) {
      if (this.isTableMissingError(e)) {
        return true;
      }
      throw e;
    }
  }
}

export class NotificationRepository implements IBaseRepository<NotificationItem> {
  private adapter: IDataAdapter<NotificationItem>;

  constructor(adapter?: IDataAdapter<NotificationItem>) {
    this.adapter = adapter || new DefaultNotificationAdapter();
  }

  public setAdapter(adapter: IDataAdapter<NotificationItem>): void {
    this.adapter = adapter;
  }

  public async getAll(options?: QueryOptions | number, offset = 0): Promise<NotificationItem[]> {
    const limit = typeof options === "number" ? options : (options?.limit ?? 100);
    const start = typeof options === "object" && options?.offset !== undefined ? options.offset : offset;

    if (!networkStatusService.isOnline) {
      return offlineNotificationCache.getNotifications(limit, start);
    }

    try {
      const items = await this.adapter.getAll({ limit, offset: start });
      offlineNotificationCache.saveNotifications(items);
      return items;
    } catch {
      return offlineNotificationCache.getNotifications(limit, start);
    }
  }

  public async getById(id: string): Promise<NotificationItem | null> {
    const cached = offlineNotificationCache.getById(id);
    if (cached) return cached;

    if (!networkStatusService.isOnline) return null;

    try {
      return await this.adapter.getById(id);
    } catch {
      return null;
    }
  }

  public async create(item: NotificationInsert): Promise<NotificationItem> {
    const defaultId = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `notif-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`;
    const newItem: NotificationItem = {
      id: item.id || defaultId,
      type: item.type,
      title: item.title,
      description: item.description,
      user_id: item.user_id,
      read: item.read ?? false,
      entity_type: item.entity_type || null,
      entity_id: item.entity_id || null,
      created_at: item.created_at || new Date().toISOString(),
    };

    offlineNotificationCache.saveNotifications([newItem]);

    if (networkStatusService.isOnline) {
      try {
        await this.adapter.create(newItem);
      } catch {
        // Fallback to offline cache
      }
    }

    return newItem;
  }

  public async update(id: string, patch: Partial<NotificationItem>): Promise<NotificationItem> {
    const existing = await this.getById(id);
    const updated: NotificationItem = {
      ...(existing || {
        id,
        type: "system_notification",
        title: "Notification",
        description: "",
        user_id: "system",
        read: false,
        created_at: new Date().toISOString(),
      }),
      ...patch,
    };

    offlineNotificationCache.saveNotifications([updated]);

    if (networkStatusService.isOnline) {
      try {
        await this.adapter.update(id, patch);
      } catch {
        // Fallback
      }
    }

    return updated;
  }

  public async markAsRead(id: string): Promise<void> {
    offlineNotificationCache.markRead(id);
    if (networkStatusService.isOnline) {
      try {
        await this.adapter.update(id, { read: true });
      } catch {
        // Ignore
      }
    }
  }

  public async markAllAsRead(): Promise<void> {
    offlineNotificationCache.markAllRead();
    if (networkStatusService.isOnline) {
      try {
        // Bulk-update all unread rows in Supabase
        await (supabase.from as any)("notifications")
          .update({ read: true })
          .eq("read", false);
      } catch {
        // Offline — cache-only is acceptable
      }
    }
  }

  public async delete(id: string): Promise<boolean> {
    offlineNotificationCache.removeNotification(id);
    if (networkStatusService.isOnline) {
      try {
        await this.adapter.delete(id);
      } catch {
        // Ignore
      }
    }
    return true;
  }

  /**
   * Subscribes to Realtime notification inserts on Supabase when online.
   */
  public subscribeRealtime(onNewNotification: (notification: NotificationItem) => void): () => void {
    if (!networkStatusService.isOnline) return () => {};

    try {
      const channel = supabase
        .channel("realtime:notifications")
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "notifications" },
          (payload: { new: Record<string, unknown> }) => {
            if (payload.new) {
              const newNotif = payload.new as unknown as NotificationItem;
              offlineNotificationCache.saveNotifications([newNotif]);
              onNewNotification(newNotif);
            }
          }
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    } catch {
      return () => {};
    }
  }
}

/** Singleton Notification Repository instance */
export const notificationRepository = new NotificationRepository();
