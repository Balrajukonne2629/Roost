/**
 * Study Activities Repository.
 *
 * Encapsulates data access for study activities (subjects, topics, projects).
 */

import { supabase } from "@/integrations/supabase/client";
import { type Database } from "@/integrations/supabase/types";
import type { IDataAdapter, QueryOptions } from "@/lib/offline/storage-adapter.interface";

export type StudyActivityRow = Database["public"]["Tables"]["study_activities"]["Row"];
export type StudyActivityInsert = Database["public"]["Tables"]["study_activities"]["Insert"];
export type StudyActivityUpdate = Database["public"]["Tables"]["study_activities"]["Update"];

class SupabaseStudyActivitiesAdapter implements IDataAdapter<StudyActivityRow> {
  async getAll(options?: QueryOptions): Promise<StudyActivityRow[]> {
    let query = supabase.from("study_activities").select("*");

    if (options?.orderBy) {
      query = query.order(options.orderBy.field as keyof StudyActivityRow, {
        ascending: options.orderBy.ascending ?? true,
      });
    } else {
      query = query.order("name", { ascending: true });
    }

    const { data, error } = await query;
    if (error) throw error;
    return data ?? [];
  }

  async getById(id: string): Promise<StudyActivityRow | null> {
    const { data, error } = await supabase
      .from("study_activities")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (error) throw error;
    return data ?? null;
  }

  async create(item: Omit<StudyActivityRow, "id"> & { id?: string }): Promise<StudyActivityRow> {
    const { data, error } = await supabase
      .from("study_activities")
      .insert(item as StudyActivityInsert)
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  async update(id: string, item: Partial<StudyActivityRow>): Promise<StudyActivityRow> {
    const { data, error } = await supabase
      .from("study_activities")
      .update(item as StudyActivityUpdate)
      .eq("id", id)
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  async delete(id: string): Promise<boolean> {
    const { error } = await supabase.from("study_activities").delete().eq("id", id);
    if (error) throw error;
    return true;
  }
}

export class StudyActivitiesRepository {
  private adapter: IDataAdapter<StudyActivityRow>;

  constructor(adapter?: IDataAdapter<StudyActivityRow>) {
    this.adapter = adapter || new SupabaseStudyActivitiesAdapter();
  }

  setAdapter(adapter: IDataAdapter<StudyActivityRow>): void {
    this.adapter = adapter;
  }

  async getAll(options?: QueryOptions): Promise<StudyActivityRow[]> {
    return this.adapter.getAll(options);
  }

  async getById(id: string): Promise<StudyActivityRow | null> {
    return this.adapter.getById(id);
  }

  async getByUserId(userId: string): Promise<StudyActivityRow[]> {
    const { data, error } = await supabase
      .from("study_activities")
      .select("*")
      .eq("user_id", userId)
      .order("name", { ascending: true });

    if (error) throw error;
    return data ?? [];
  }

  async create(data: StudyActivityInsert): Promise<StudyActivityRow> {
    return this.adapter.create(data as StudyActivityRow);
  }

  async update(id: string, data: StudyActivityUpdate): Promise<StudyActivityRow> {
    return this.adapter.update(id, data as Partial<StudyActivityRow>);
  }

  async delete(id: string): Promise<boolean> {
    return this.adapter.delete(id);
  }
}

export const studyActivitiesRepository = new StudyActivitiesRepository();
