/**
 * Local storage adapter interfaces for offline-first architecture.
 *
 * Repositories consume these abstractions, allowing seamless switching
 * between remote (e.g. Supabase) and local data engines (e.g. LocalStorage, IndexedDB).
 */

export interface QueryFilter {
  field: string;
  operator: "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "in" | "contains";
  value: unknown;
}

export interface QueryOptions {
  filters?: QueryFilter[];
  orderBy?: { field: string; ascending?: boolean };
  limit?: number;
  offset?: number;
}

/**
 * Generic data adapter interface for CRUD operations on any entity type.
 */
export interface IDataAdapter<T extends { id: string }> {
  getAll(options?: QueryOptions): Promise<T[]>;
  getById(id: string): Promise<T | null>;
  create(item: Omit<T, "id"> & { id?: string }): Promise<T>;
  update(id: string, item: Partial<T>): Promise<T>;
  delete(id: string): Promise<boolean>;
}

/**
 * Base Repository interface exposing standard data access methods.
 */
export interface IBaseRepository<T extends { id: string }> {
  setAdapter(adapter: IDataAdapter<T>): void;
  getAll(options?: QueryOptions): Promise<T[]>;
  getById(id: string): Promise<T | null>;
  create(data: Omit<T, "id"> & { id?: string }): Promise<T>;
  update(id: string, data: Partial<T>): Promise<T>;
  delete(id: string): Promise<boolean>;
}
