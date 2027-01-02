import { Capacitor, registerPlugin } from "@capacitor/core";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";

export const android = Capacitor.getPlatform() === "android";
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
export function checkAndroidEndpoint() {
  if (Capacitor.DEBUG === true && url === "http://127.0.0.1:54321") return;
  if (/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url)) return;
  throw new Error("Supabase endpoint is not allowed for this Android build");
}
type PublicSession = Pick<Session, "access_token" | "expires_at" | "user">;
type Listener = (event: AuthChangeEvent, session: PublicSession | null) => void;
const listeners = new Set<Listener>();
const native = registerPlugin<{
  invoke(options: { op: string; body?: object; remember: boolean; url: string; key: string }): Promise<Partial<PublicSession>>;
}>("NativeAuth");

export async function handoff(
  storageKey: string,
  local: Storage,
  temporary: Storage,
  transfer: (session: object, remember: boolean) => Promise<unknown>
) {
  const remember = local.getItem("roost-auth-storage") !== "session";
  const raw = (remember ? local : temporary).getItem(storageKey);
  if (raw) await transfer(JSON.parse(raw), remember);
  // Purge both locations, including a stale copy from an earlier Remember Me choice.
  for (const storage of [local, temporary]) {
    storage.removeItem(storageKey);
    storage.removeItem(storageKey + "-code-verifier");
    storage.removeItem(storageKey + "-user");
  }
}

let ready: Promise<unknown> | undefined;
let access: string | undefined;
let onToken: (token: string | null) => void = () => {};
export function bindRealtime(callback: typeof onToken) {
  onToken = callback;
}
function publish(event: AuthChangeEvent, session: PublicSession | null) {
  access = session?.access_token;
  onToken(access ?? null);
  listeners.forEach(listener => listener(event, session));
}

async function invoke(op: string, body?: object) {
  checkAndroidEndpoint();
  const storageKey = `sb-${new URL(url).hostname.split(".")[0]}-auth-token`;
  ready ??= handoff(storageKey, localStorage, sessionStorage, (legacy, remember) =>
    native.invoke({ url, key, op: "handoff", body: legacy, remember })
  ).catch(error => {
    ready = undefined;
    throw error;
  });
  await ready;
  try {
    const result = await native.invoke({
      url, key, op, body, remember: localStorage.getItem("roost-auth-storage") !== "session"
    });
    const session = result.access_token && result.user ? {
      access_token: result.access_token, expires_at: result.expires_at, user: result.user
    } : null;
    if (session && (op !== "session" || access !== session.access_token)) {
      publish(op === "session" ? "TOKEN_REFRESHED" : op === "update" ? "USER_UPDATED" : "SIGNED_IN", session);
    } else if (op === "session" && !session && access) publish("SIGNED_OUT", null);
    return { data: { session, user: session?.user ?? null }, error: null };
  } catch (error) {
    if ((error as { code?: string }).code === "EXPIRED") publish("SIGNED_OUT", null);
    throw error;
  } finally {
    if (op === "logout") publish("SIGNED_OUT", null);
  }
}

export async function androidAccessToken() {
  return (await invoke("session")).data.session?.access_token ?? null;
}

function captcha(token?: string) {
  return { gotrue_meta_security: { captcha_token: token } };
}

export const androidAuth = {
  getSession: () => invoke("session"),
  onAuthStateChange(listener: Listener) {
    listeners.add(listener);
    return { data: { subscription: { unsubscribe: () => listeners.delete(listener) } } };
  },
  signInWithPassword: (body: object) => invoke("password", body),
  signUp: ({ email, password, options }: {
    email: string; password: string; options: { data: object; captchaToken?: string }
  }) => invoke("signup", { email, password, data: options.data, ...captcha(options.captchaToken) }),
  verifyOtp: (body: object) => invoke("verify", body),
  resend: ({ email, type, options }: { email: string; type: string; options: { captchaToken?: string } }) =>
    invoke("resend", { email, type, ...captcha(options.captchaToken) }),
  resetPasswordForEmail: (email: string, options: { captchaToken?: string }) =>
    invoke("recover", { email, ...captcha(options.captchaToken) }),
  updateUser: (body: object) => invoke("update", body),
  signOut: (options?: { scope: "others" }) => invoke(options ? "others" : "logout"),
};
