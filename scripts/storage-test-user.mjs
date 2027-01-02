import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { connectDb } from "./db-common.mjs";

// HTTP tests require a committed Auth user visible to the local Storage service.
export async function withStorageUser(run) {
  const url = process.env.VITE_SUPABASE_URL;
  const anon = process.env.VITE_SUPABASE_ANON_KEY;
  assert.ok(anon, "Local anon key required for Storage tests");
  const adminDb = await connectDb();
  const supabase = createClient(url, anon, { auth: { persistSession: false } });
  const email = `storage-${randomUUID()}@roost-test.local`;
  const password = randomUUID();
  let userId;
  try {
    const { data, error } = await supabase.auth.signUp({ email, password });
    assert.ifError(error);
    userId = data.user?.id;
    assert.ok(userId, "temp user created");
    if (!data.session) {
      await adminDb.query("update auth.users set email_confirmed_at = now() where id = $1", [userId]);
      const { error: signInErr } = await supabase.auth.signInWithPassword({ email, password });
      assert.ifError(signInErr);
    }
    const { data: { session } } = await supabase.auth.getSession();
    assert.equal(session?.user.id, userId);
    await run({ supabase, userId, url, anon, token: session.access_token });
  } finally {
    try {
      if (userId) await adminDb.query("delete from auth.users where id = $1", [userId]);
    } finally {
      await adminDb.end();
    }
  }
}
