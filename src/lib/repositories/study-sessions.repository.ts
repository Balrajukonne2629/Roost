/**
 * Study Sessions Repository.
 *
 * Encapsulates all data access for study sessions.
 * Decouples UI components from direct Supabase or DB calls.
 */

import { supabase } from "@/integrations/supabase/client";
import { type Database } from "@/integrations/supabase/types";
import type { IDataAdapter, QueryOptions } from "@/lib/offline/storage-adapter.interface";

export type StudySessionRow = Database["public"]["Tables"]["study_sessions"]["Row"];
export type StudySessionInsert = Database["public"]["Tables"]["study_sessions"]["Insert"];
export type StudySessionUpdate = Database["public"]["Tables"]["study_sessions"]["Update"];

class SupabaseStudySessionsAdapter implements IDataAdapter<StudySessionRow> {
  async getAll(options?: QueryOptions): Promise<StudySessionRow[]> {
    let query = supabase.from("study_sessions").select("*, study_activities(name)");

    if (options?.orderBy) {
      query = query.order(options.orderBy.field as keyof StudySessionRow, {
        ascending: options.orderBy.ascending ?? true,
      });
    }

    if (options?.limit) {
      query = query.limit(options.limit);
    }

    const { data, error } = await query;
    if (error) throw error;
    return (data ?? []) as unknown as StudySessionRow[];
  }

  async getById(id: string): Promise<StudySessionRow | null> {
    const { data, error } = await supabase
      .from("study_sessions")
      .select("*, study_activities(name)")
      .eq("id", id)
      .maybeSingle();

    if (error) throw error;
    return (data as unknown as StudySessionRow) ?? null;
  }

  async create(item: Omit<StudySessionRow, "id"> & { id?: string }): Promise<StudySessionRow> {
    const { data, error } = await supabase
      .from("study_sessions")
      .insert(item as StudySessionInsert)
      .select()
      .single();

    if (error) throw error;
    return data as StudySessionRow;
  }

  async update(id: string, item: Partial<StudySessionRow>): Promise<StudySessionRow> {
    const { data, error } = await supabase
      .from("study_sessions")
      .update(item as StudySessionUpdate)
      .eq("id", id)
      .select()
      .single();

    if (error) throw error;
    return data as StudySessionRow;
  }

  async delete(id: string): Promise<boolean> {
    const { error } = await supabase.from("study_sessions").delete().eq("id", id);
    if (error) throw error;
    return true;
  }
}

export class StudySessionsRepository {
  private adapter: IDataAdapter<StudySessionRow>;

  constructor(adapter?: IDataAdapter<StudySessionRow>) {
    this.adapter = adapter || new SupabaseStudySessionsAdapter();
  }

  setAdapter(adapter: IDataAdapter<StudySessionRow>): void {
    this.adapter = adapter;
  }

  async getAll(options?: QueryOptions): Promise<StudySessionRow[]> {
    return this.adapter.getAll(options);
  }

  async getById(id: string): Promise<StudySessionRow | null> {
    return this.adapter.getById(id);
  }

  async getByUserId(userId: string, gteDate?: string): Promise<StudySessionRow[]> {
    let query = supabase
      .from("study_sessions")
      .select("*, study_activities(name)")
      .eq("user_id", userId);

    if (gteDate) {
      query = query.gte("started_at", gteDate);
    }

    const { data, error } = await query.order("started_at", { ascending: true });
    if (error) throw error;
    return (data ?? []) as unknown as StudySessionRow[];
  }

  async create(data: StudySessionInsert): Promise<StudySessionRow> {
    return this.adapter.create(data as StudySessionRow);
  }

  async update(id: string, data: StudySessionUpdate): Promise<StudySessionRow> {
    return this.adapter.update(id, data as Partial<StudySessionRow>);
  }

  async delete(id: string): Promise<boolean> {
    return this.adapter.delete(id);
  }
}

export const studySessionsRepository = new StudySessionsRepository();
