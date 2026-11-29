/**
 * Study Sessions Repository.
 *
 * Encapsulates all data access for study sessions.
 * Decouples UI components from direct Supabase or DB calls.
 */

import { supabase } from "@/integrations/supabase/client";
import { type Database } from "@/integrations/supabase/types";
import type { IDataAdapter, QueryOptions } from "@/lib/offline/storage-adapter.interface";
import { verifySessionPayload, ConflictError } from "@/lib/session-lifecycle";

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
    console.log(
      "[STUDY_TIMER_TRACE] Step 7: Executing Supabase INSERT request for study_sessions",
      item,
    );

    const { data, error } = await supabase
      .from("study_sessions")
      .insert(item as StudySessionInsert)
      .select()
      .single();

    if (error) {
      console.error("[STUDY_TIMER_TRACE] Step 9: Supabase INSERT returned ERROR!", {
        message: error.message,
        code: error.code,
        details: error.details,
        hint: error.hint,
      });
      throw error;
    }

    console.log("[STUDY_TIMER_TRACE] Step 8: Supabase INSERT returned SUCCESS", data);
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
  private listeners: Set<() => void> = new Set();

  constructor(adapter?: IDataAdapter<StudySessionRow>) {
    this.adapter = adapter || new SupabaseStudySessionsAdapter();
  }

  setAdapter(adapter: IDataAdapter<StudySessionRow>): void {
    this.adapter = adapter;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    console.log("[STUDY_TIMER_TRACE] Step 13: Repository subscribers fired", {
      listenerCount: this.listeners.size,
    });
    this.listeners.forEach((fn) => fn());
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

  private inFlightCreates: Map<string, Promise<StudySessionRow>> = new Map();
  private recentCreates: Map<string, { row: StudySessionRow; timestamp: number }> = new Map();

  async create(data: StudySessionInsert): Promise<StudySessionRow> {
    const dedupeKey = `${data.user_id}_${data.started_at}`;

    // 1. Check if recently created in the last 20 seconds
    const recent = this.recentCreates.get(dedupeKey);
    if (recent && Date.now() - recent.timestamp < 20000) {
      console.warn(
        "[StudySessionsRepository] Deduplicating rapid repeat create call for session:",
        dedupeKey,
      );
      return recent.row;
    }

    // 2. Check if already in-flight
    const existingInFlight = this.inFlightCreates.get(dedupeKey);
    if (existingInFlight) {
      console.warn(
        "[StudySessionsRepository] Joining existing in-flight create operation for session:",
        dedupeKey,
      );
      return existingInFlight;
    }

    const promise = (async () => {
      try {
        let res: StudySessionRow;
        try {
          res = await this.adapter.create(data as StudySessionRow);
        } catch (err: unknown) {
          // PostgreSQL 23505 unique_violation handling on primary key id
          const e = err as { code?: string; message?: string } | null;
          const isUniqueViolation =
            e?.code === "23505" ||
            e?.message?.includes("duplicate key") ||
            e?.message?.includes("23505");
          if (isUniqueViolation && data.id) {
            console.info(
              "[StudySessionsRepository] 23505 unique_violation encountered for id:",
              data.id,
              "Verifying existing record...",
            );
            // Step 1 & 2: Fetch existing record. If fetch fails (network drop), rethrow err so caller retries without marking synced
            const existing = await this.adapter.getById(data.id);
            if (!existing) {
              // Could not retrieve existing record; treat as transient verification failure
              throw err;
            }
            // Step 3: Verify all 6 immutable & finalization fields match exactly
            const isIdentical = verifySessionPayload(
              {
                user_id: existing.user_id,
                started_at: existing.started_at,
                ended_at: existing.ended_at,
                focus_seconds: existing.focus_seconds ?? 0,
                break_seconds: existing.break_seconds ?? 0,
                subject: existing.subject,
              },
              {
                user_id: data.user_id,
                started_at: data.started_at,
                ended_at: data.ended_at,
                focus_seconds: data.focus_seconds ?? 0,
                break_seconds: data.break_seconds ?? 0,
                subject: data.subject,
              },
            );

            if (isIdentical) {
              console.info(
                "[StudySessionsRepository] Idempotent retry confirmed: identical logical session already committed for id:",
                data.id,
              );
              res = existing;
            } else if (
              existing.user_id === data.user_id &&
              new Date(existing.started_at).getTime() === new Date(data.started_at).getTime() &&
              existing.subject.trim() === data.subject.trim()
            ) {
              console.info(
                "[StudySessionsRepository] Idempotent repeat stop confirmed: session already finalized for id:",
                data.id,
              );
              res = existing;
            } else {
              console.error(
                "[StudySessionsRepository] Fatal collision: existing row differs from candidate payload for id:",
                data.id,
              );
              throw new ConflictError(
                `CONFLICT_PAYLOAD_MISMATCH: Existing session ${data.id} contradicts candidate payload`,
              );
            }
          } else {
            throw err;
          }
        }
        this.recentCreates.set(dedupeKey, { row: res, timestamp: Date.now() });
        this.notify();
        return res;
      } finally {
        this.inFlightCreates.delete(dedupeKey);
      }
    })();

    this.inFlightCreates.set(dedupeKey, promise);
    return promise;
  }

  async update(id: string, data: StudySessionUpdate): Promise<StudySessionRow> {
    const res = await this.adapter.update(id, data as Partial<StudySessionRow>);
    this.notify();
    return res;
  }

  async delete(id: string): Promise<boolean> {
    const res = await this.adapter.delete(id);
    this.notify();
    return res;
  }
}

export const studySessionsRepository = new StudySessionsRepository();
