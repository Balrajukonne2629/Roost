/**
 * Tasks Repository.
 *
 * Encapsulates all data access operations for user tasks (todos).
 */

import { supabase } from "@/integrations/supabase/client";
import { type Database } from "@/integrations/supabase/types";
import type { IDataAdapter, QueryOptions } from "@/lib/offline/storage-adapter.interface";

export type TaskRow = Database["public"]["Tables"]["todos"]["Row"];
export type TaskInsert = Database["public"]["Tables"]["todos"]["Insert"];
export type TaskUpdate = Database["public"]["Tables"]["todos"]["Update"];

class SupabaseTasksAdapter implements IDataAdapter<TaskRow> {
  async getAll(options?: QueryOptions): Promise<TaskRow[]> {
    let query = supabase.from("todos").select("*");

    if (options?.orderBy) {
      query = query.order(options.orderBy.field as keyof TaskRow, {
        ascending: options.orderBy.ascending ?? true,
      });
    } else {
      query = query.order("created_at", { ascending: false });
    }

    if (options?.limit) {
      query = query.limit(options.limit);
    }

    const { data, error } = await query;
    if (error) throw error;
    return data ?? [];
  }

  async getById(id: string): Promise<TaskRow | null> {
    const { data, error } = await supabase
      .from("todos")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (error) throw error;
    return data ?? null;
  }

  async create(item: Omit<TaskRow, "id"> & { id?: string }): Promise<TaskRow> {
    const { data, error } = await supabase
      .from("todos")
      .insert(item as TaskInsert)
      .select()
      .single();

    if (error) {
      console.error("❌ [TasksRepository.create] ERROR:", {
        item,
        message: error.message,
        code: error.code,
        details: error.details,
        hint: error.hint,
        errorObj: error,
      });
      throw error;
    }
    return data;
  }

  async update(id: string, item: Partial<TaskRow>): Promise<TaskRow> {
    const { data, error } = await supabase
      .from("todos")
      .update(item as TaskUpdate)
      .eq("id", id)
      .select()
      .single();

    if (error) {
      console.error("❌ [TasksRepository.update] ERROR:", {
        id,
        item,
        message: error.message,
        code: error.code,
        details: error.details,
        hint: error.hint,
        errorObj: error,
      });
      throw error;
    }
    return data;
  }

  async delete(id: string): Promise<boolean> {
    const { error } = await supabase.from("todos").delete().eq("id", id);
    if (error) throw error;
    return true;
  }
}

export class TasksRepository {
  private adapter: IDataAdapter<TaskRow>;

  constructor(adapter?: IDataAdapter<TaskRow>) {
    this.adapter = adapter || new SupabaseTasksAdapter();
  }

  setAdapter(adapter: IDataAdapter<TaskRow>): void {
    this.adapter = adapter;
  }

  async getAll(options?: QueryOptions): Promise<TaskRow[]> {
    return this.adapter.getAll(options);
  }

  async getById(id: string): Promise<TaskRow | null> {
    return this.adapter.getById(id);
  }

  async getByUserId(creatorId: string): Promise<TaskRow[]> {
    const { data, error } = await supabase
      .from("todos")
      .select("*")
      .eq("creator_id", creatorId)
      .order("created_at", { ascending: false });

    if (error) throw error;
    return data ?? [];
  }

  async create(data: TaskInsert): Promise<TaskRow> {
    return this.adapter.create(data as TaskRow);
  }

  async update(id: string, data: TaskUpdate): Promise<TaskRow> {
    return this.adapter.update(id, data as Partial<TaskRow>);
  }

  async delete(id: string): Promise<boolean> {
    return this.adapter.delete(id);
  }
}

export const tasksRepository = new TasksRepository();
