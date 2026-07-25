/**
 * Calendar Events Repository.
 *
 * Encapsulates all data access operations for calendar events.
 */

import { supabase } from "@/integrations/supabase/client";
import { type Database } from "@/integrations/supabase/types";
import type { IDataAdapter, QueryOptions } from "@/lib/offline/storage-adapter.interface";

export type CalendarEventRow = Database["public"]["Tables"]["calendar_events"]["Row"];
export type CalendarEventInsert = Database["public"]["Tables"]["calendar_events"]["Insert"];
export type CalendarEventUpdate = Database["public"]["Tables"]["calendar_events"]["Update"];

class SupabaseCalendarEventsAdapter implements IDataAdapter<CalendarEventRow> {
  async getAll(options?: QueryOptions): Promise<CalendarEventRow[]> {
    let query = supabase.from("calendar_events").select("*");

    if (options?.orderBy) {
      query = query.order(options.orderBy.field as keyof CalendarEventRow, {
        ascending: options.orderBy.ascending ?? true,
      });
    } else {
      query = query.order("starts_at", { ascending: true });
    }

    if (options?.limit) {
      query = query.limit(options.limit);
    }

    const { data, error } = await query;
    if (error) throw error;
    return data ?? [];
  }

  async getById(id: string): Promise<CalendarEventRow | null> {
    const { data, error } = await supabase
      .from("calendar_events")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (error) throw error;
    return data ?? null;
  }

  async create(item: Omit<CalendarEventRow, "id"> & { id?: string }): Promise<CalendarEventRow> {
    const { data, error } = await supabase
      .from("calendar_events")
      .insert(item as CalendarEventInsert)
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  async update(id: string, item: Partial<CalendarEventRow>): Promise<CalendarEventRow> {
    const { data, error } = await supabase
      .from("calendar_events")
      .update(item as CalendarEventUpdate)
      .eq("id", id)
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  async delete(id: string): Promise<boolean> {
    const { error } = await supabase.from("calendar_events").delete().eq("id", id);
    if (error) throw error;
    return true;
  }
}

export class CalendarEventsRepository {
  private adapter: IDataAdapter<CalendarEventRow>;

  constructor(adapter?: IDataAdapter<CalendarEventRow>) {
    this.adapter = adapter || new SupabaseCalendarEventsAdapter();
  }

  setAdapter(adapter: IDataAdapter<CalendarEventRow>): void {
    this.adapter = adapter;
  }

  async getAll(options?: QueryOptions): Promise<CalendarEventRow[]> {
    return this.adapter.getAll(options);
  }

  async getById(id: string): Promise<CalendarEventRow | null> {
    return this.adapter.getById(id);
  }

  async getByRange(creatorId: string, startDateIso: string, endDateIso: string): Promise<CalendarEventRow[]> {
    const { data, error } = await supabase
      .from("calendar_events")
      .select("*")
      .eq("creator_id", creatorId)
      .gte("starts_at", startDateIso)
      .lte("starts_at", endDateIso)
      .order("starts_at", { ascending: true });

    if (error) throw error;
    return data ?? [];
  }

  async create(data: CalendarEventInsert): Promise<CalendarEventRow> {
    return this.adapter.create(data as CalendarEventRow);
  }

  async update(id: string, data: CalendarEventUpdate): Promise<CalendarEventRow> {
    return this.adapter.update(id, data as Partial<CalendarEventRow>);
  }

  async delete(id: string): Promise<boolean> {
    return this.adapter.delete(id);
  }
}

export const calendarEventsRepository = new CalendarEventsRepository();
