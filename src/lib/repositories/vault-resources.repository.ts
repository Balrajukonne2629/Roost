/**
 * Vault Resources Repository.
 *
 * Encapsulates all data access operations for Knowledge Vault items / resources.
 */

import { supabase } from "@/integrations/supabase/client";
import { type Database } from "@/integrations/supabase/types";
import type { IDataAdapter, QueryOptions } from "@/lib/offline/storage-adapter.interface";

export type VaultResourceRow = Database["public"]["Tables"]["vault_items"]["Row"];
export type VaultResourceInsert = Database["public"]["Tables"]["vault_items"]["Insert"];
export type VaultResourceUpdate = Database["public"]["Tables"]["vault_items"]["Update"];

class SupabaseVaultResourcesAdapter implements IDataAdapter<VaultResourceRow> {
  async getAll(options?: QueryOptions): Promise<VaultResourceRow[]> {
    let query = supabase.from("vault_items").select("*");

    if (options?.orderBy) {
      query = query.order(options.orderBy.field as keyof VaultResourceRow, {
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

  async getById(id: string): Promise<VaultResourceRow | null> {
    const { data, error } = await supabase
      .from("vault_items")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (error) throw error;
    return data ?? null;
  }

  async create(item: Omit<VaultResourceRow, "id"> & { id?: string }): Promise<VaultResourceRow> {
    const { data, error } = await supabase
      .from("vault_items")
      .insert(item as VaultResourceInsert)
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  async update(id: string, item: Partial<VaultResourceRow>): Promise<VaultResourceRow> {
    const { data, error } = await supabase
      .from("vault_items")
      .update(item as VaultResourceUpdate)
      .eq("id", id)
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  async delete(id: string): Promise<boolean> {
    const { error } = await supabase.from("vault_items").delete().eq("id", id);
    if (error) throw error;
    return true;
  }
}

export class VaultResourcesRepository {
  private adapter: IDataAdapter<VaultResourceRow>;

  constructor(adapter?: IDataAdapter<VaultResourceRow>) {
    this.adapter = adapter || new SupabaseVaultResourcesAdapter();
  }

  setAdapter(adapter: IDataAdapter<VaultResourceRow>): void {
    this.adapter = adapter;
  }

  async getAll(options?: QueryOptions): Promise<VaultResourceRow[]> {
    return this.adapter.getAll(options);
  }

  async getById(id: string): Promise<VaultResourceRow | null> {
    return this.adapter.getById(id);
  }

  async getByUserId(userId: string): Promise<VaultResourceRow[]> {
    const { data, error } = await supabase
      .from("vault_items")
      .select("*")
      .eq("created_by", userId)
      .order("created_at", { ascending: false });

    if (error) throw error;
    return data ?? [];
  }

  async create(data: VaultResourceInsert): Promise<VaultResourceRow> {
    return this.adapter.create(data as VaultResourceRow);
  }

  async update(id: string, data: VaultResourceUpdate): Promise<VaultResourceRow> {
    return this.adapter.update(id, data as Partial<VaultResourceRow>);
  }

  async delete(id: string): Promise<boolean> {
    return this.adapter.delete(id);
  }
}

export const vaultResourcesRepository = new VaultResourcesRepository();
