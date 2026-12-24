import { android, androidAccessToken, androidAuth, bindRealtime } from "./android-auth";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const STORAGE_MODE_KEY = "roost-auth-storage";

let client: SupabaseClient<Database> | null = null;

/**
 * Storage adapter that routes auth persistence to localStorage or sessionStorage
 * based on the user's "Remember me" choice at sign in (R-AUTH-02, B-041).
 */
const authStorage = {
  getItem(key: string): string | null {
    const mode = localStorage.getItem(STORAGE_MODE_KEY);
    return mode === "session" ? sessionStorage.getItem(key) : localStorage.getItem(key);
  },
  setItem(key: string, value: string): void {
    const mode = localStorage.getItem(STORAGE_MODE_KEY);
    if (mode === "session") {
      sessionStorage.setItem(key, value);
    } else {
      localStorage.setItem(key, value);
    }
  },
  removeItem(key: string): void {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  },
};

export function setAuthPersistenceMode(rememberMe: boolean): void {
  localStorage.setItem(STORAGE_MODE_KEY, rememberMe ? "local" : "session");
}

export function getSupabase(): SupabaseClient<Database> {
  if (!url || !anonKey) {
    throw new Error(
      "Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY. Copy .env.example to .env and fill both."
    );
  }
  if (!client) {
    if (android) {
      if (url !== "http://127.0.0.1:54321") throw new Error("Android spike requires local Supabase");
      const nativeClient = createClient<Database>(url, anonKey, { accessToken: androidAccessToken });
      bindRealtime(token => {
        if (!token) void nativeClient.removeAllChannels();
        void nativeClient.realtime.setAuth(token);
      });
      return (client = nativeClient);
    }
    client = createClient<Database>(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        storage: authStorage,
      },
    });
  }
  return client;
}

export function isSupabaseConfigured(): boolean {
  return Boolean(url && anonKey);
}

export function getAuth() {
  return android ? androidAuth : getSupabase().auth;
}
