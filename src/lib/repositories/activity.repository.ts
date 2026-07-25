/**
 * Dedicated Activity Repository & Model.
 *
 * Single point of access for team activity events in Supabase and local cache.
 * Exposes realtime subscription hooks for online live stream.
 */

import { supabase } from "@/integrations/supabase/client";
import type { IBaseRepository, IDataAdapter, QueryOptions } from "@/lib/offline/storage-adapter.interface";
import { networkStatusService } from "@/lib/offline/use-network-status";
import { offlineActivityCache } from "@/lib/offline/offline-activity-cache";

export type ActivityType =
  | "study_session_started"
  | "study_session_completed"
  | "task_created"
  | "task_completed"
  | "calendar_event_created"
  | "calendar_event_updated"
  | "resource_uploaded"
  | "resource_updated"
  | "member_joined"
  | "member_left"
  | string;

export interface ActivityItem {
  id: string;
  type: ActivityType;
  user_id: string;
  user_name: string;
  user_avatar?: string | null;
  description: string;
  entity_type?: string | null;
  entity_id?: string | null;
  created_at: string;
}

export type ActivityInsert = Omit<ActivityItem, "id" | "created_at"> & {
  id?: string;
  created_at?: string;
};

class DefaultActivityAdapter implements IDataAdapter<ActivityItem> {
  private tableName = "team_activities";

  async getAll(options?: QueryOptions): Promise<ActivityItem[]> {
    const limit = options?.limit ?? 50;
    const offset = options?.offset ?? 0;

    const { data, error } = await (supabase.from as any)(this.tableName)
      .select("*")
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) throw error;
    return (data ?? []) as ActivityItem[];
  }

  async getById(id: string): Promise<ActivityItem | null> {
    const { data, error } = await (supabase.from as any)(this.tableName)
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (error) throw error;
    return (data as ActivityItem) ?? null;
  }

  async create(item: Partial<ActivityItem>): Promise<ActivityItem> {
    const { data, error } = await (supabase.from as any)(this.tableName)
      .insert([item])
      .select()
      .single();

    if (error) throw error;
    return data as ActivityItem;
  }

  async update(id: string, item: Partial<ActivityItem>): Promise<ActivityItem> {
    const { data, error } = await (supabase.from as any)(this.tableName)
      .update(item)
      .eq("id", id)
      .select()
      .single();

    if (error) throw error;
    return data as ActivityItem;
  }

  async delete(id: string): Promise<boolean> {
    const { error } = await (supabase.from as any)(this.tableName)
      .delete()
      .eq("id", id);

    if (error) throw error;
    return true;
  }
}

export class ActivityRepository implements IBaseRepository<ActivityItem> {
  private adapter: IDataAdapter<ActivityItem>;

  constructor(adapter?: IDataAdapter<ActivityItem>) {
    this.adapter = adapter || new DefaultActivityAdapter();
  }

  public setAdapter(adapter: IDataAdapter<ActivityItem>): void {
    this.adapter = adapter;
  }

  public async getAll(options?: QueryOptions | number, offset = 0): Promise<ActivityItem[]> {
    const limit = typeof options === "number" ? options : (options?.limit ?? 50);
    const start = typeof options === "object" && options?.offset !== undefined ? options.offset : offset;

    if (!networkStatusService.isOnline) {
      return offlineActivityCache.getActivities(limit, start);
    }

    try {
      const items = await this.adapter.getAll({ limit, offset: start });
      offlineActivityCache.saveActivities(items);
      return items;
    } catch {
      return offlineActivityCache.getActivities(limit, start);
    }
  }

  public async getById(id: string): Promise<ActivityItem | null> {
    const cached = offlineActivityCache.getById(id);
    if (cached) return cached;

    if (!networkStatusService.isOnline) return null;

    try {
      return await this.adapter.getById(id);
    } catch {
      return null;
    }
  }

  public async create(item: ActivityInsert): Promise<ActivityItem> {
    const newItem: ActivityItem = {
      id: item.id || `act-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      type: item.type,
      user_id: item.user_id,
      user_name: item.user_name,
      user_avatar: item.user_avatar || null,
      description: item.description,
      entity_type: item.entity_type || null,
      entity_id: item.entity_id || null,
      created_at: item.created_at || new Date().toISOString(),
    };

    offlineActivityCache.saveActivities([newItem]);

    if (networkStatusService.isOnline) {
      try {
        await this.adapter.create(newItem);
      } catch {
        // Handled via offline cache fallback
      }
    }

    return newItem;
  }

  public async update(id: string, patch: Partial<ActivityItem>): Promise<ActivityItem> {
    const existing = await this.getById(id);
    const updated: ActivityItem = {
      ...(existing || {
        id,
        type: "unknown",
        user_id: "system",
        user_name: "System",
        description: "",
        created_at: new Date().toISOString(),
      }),
      ...patch,
    };

    offlineActivityCache.saveActivities([updated]);

    if (networkStatusService.isOnline) {
      try {
        await this.adapter.update(id, patch);
      } catch {
        // Handled via offline cache
      }
    }

    return updated;
  }

  public async delete(id: string): Promise<boolean> {
    offlineActivityCache.removeActivity(id);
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
   * Subscribes to Realtime inserts on the team_activities table when online.
   */
  public subscribeRealtime(onNewActivity: (activity: ActivityItem) => void): () => void {
    if (!networkStatusService.isOnline) return () => {};

    try {
      const channel = supabase
        .channel("realtime:team_activities")
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "team_activities" },
          (payload: { new: Record<string, unknown> }) => {
            if (payload.new) {
              const newAct = payload.new as unknown as ActivityItem;
              offlineActivityCache.saveActivities([newAct]);
              onNewActivity(newAct);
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

/** Singleton Activity Repository instance */
export const activityRepository = new ActivityRepository();
