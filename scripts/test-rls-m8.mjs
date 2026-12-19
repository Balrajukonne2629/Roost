import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { connectDb } from "./db-common.mjs";
import { USERS, assertLocalUrl, asUser, expectThrows, seedTestUsers } from "./rls-harness.mjs";

assertLocalUrl(process.env.SUPABASE_DB_URL, "SUPABASE_DB_URL");
if (process.env.VITE_SUPABASE_URL) {
  assertLocalUrl(process.env.VITE_SUPABASE_URL, "VITE_SUPABASE_URL");
}

const client = await connectDb();
try {
  await client.query("begin");
  await seedTestUsers(client);

  // 1. Verify bucket limits & MIME allowlists
  const { rows: buckets } = await client.query(
    "select id, public, file_size_limit, allowed_mime_types from storage.buckets where id in ('avatars', 'roost-vault') order by id"
  );
  assert.equal(buckets.length, 2);

  const avatars = buckets[0];
  assert.equal(avatars.id, "avatars");
  assert.equal(avatars.public, false);
  assert.equal(Number(avatars.file_size_limit), 2097152);
  assert.deepEqual(avatars.allowed_mime_types, ["image/png", "image/jpeg", "image/webp"]);

  const vault = buckets[1];
  assert.equal(vault.id, "roost-vault");
  assert.equal(vault.public, false);
  assert.equal(Number(vault.file_size_limit), 10485760);
  assert.equal(vault.allowed_mime_types.length, 11);

  // 2. Setup Team A (Alice + Bob) and Team B (Carol)
  const teamA = await asUser(client, USERS.alice, async () => {
    const { rows } = await client.query(
      "select * from public.create_team('Team Alpha', 'team-alpha')"
    );
    return rows[0];
  });
  const reqBob = await asUser(client, USERS.bob, async () => {
    const { rows } = await client.query("select * from public.request_to_join_team($1)", [
      teamA.join_code,
    ]);
    return rows[0];
  });
  await asUser(client, USERS.alice, async () => {
    await client.query("select public.review_join_request($1, true)", [reqBob.id]);
  });
  await asUser(client, USERS.carol, async () => {
    await client.query("select * from public.create_team('Team Beta', 'team-beta')");
  });

  const alicePath = `${USERS.alice}/avatar.png`;

  // 3. Alice uploads to own folder
  await asUser(client, USERS.alice, async () => {
    await client.query(
      "insert into storage.objects (bucket_id, name, owner, metadata) values ('avatars', $1, $2, '{\"mimetype\":\"image/png\",\"size\":1024}'::jsonb)",
      [alicePath, USERS.alice]
    );
  });

  // 4. Stranger (Carol) cannot read Alice's avatar and cannot upload to Alice's folder
  await asUser(client, USERS.carol, async () => {
    const { rows } = await client.query(
      "select id from storage.objects where bucket_id = 'avatars' and name = $1",
      [alicePath]
    );
    assert.equal(rows.length, 0, "stranger must not read Alice's avatar");

    await expectThrows(
      client,
      () =>
        client.query(
          "insert into storage.objects (bucket_id, name, owner) values ('avatars', $1, $2)",
          [`${USERS.alice}/spoof.png`, USERS.carol]
        ),
      "stranger cannot upload to another user's folder"
    );
  });

  // 5. Teammate (Bob) CAN read Alice's avatar, CANNOT upload/update in Alice's folder
  await asUser(client, USERS.bob, async () => {
    const { rows } = await client.query(
      "select id from storage.objects where bucket_id = 'avatars' and name = $1",
      [alicePath]
    );
    assert.equal(rows.length, 1, "teammate must be able to read Alice's avatar");

    await expectThrows(
      client,
      () =>
        client.query(
          "insert into storage.objects (bucket_id, name, owner) values ('avatars', $1, $2)",
          [`${USERS.alice}/bob-spoof.png`, USERS.bob]
        ),
      "teammate cannot upload to Alice's folder"
    );

    const upd = await client.query(
      "update storage.objects set metadata = '{}'::jsonb where bucket_id = 'avatars' and name = $1 returning id",
      [alicePath]
    );
    assert.equal(upd.rowCount, 0, "teammate cannot update Alice's avatar");
  });

  // 6. Alice can update her own avatar
  await asUser(client, USERS.alice, async () => {
    const upd = await client.query(
      "update storage.objects set metadata = '{\"mimetype\":\"image/webp\",\"size\":2048}'::jsonb where bucket_id = 'avatars' and name = $1 returning id",
      [alicePath]
    );
    assert.equal(upd.rowCount, 1);
  });

  await client.query("rollback");
} finally {
  await client.query("rollback").catch(() => {});
  await client.end();
}

// 7. Live Storage HTTP API checks: oversize (>2MB), wrong MIME, and cross-folder upload rejected
const url = process.env.VITE_SUPABASE_URL;
const anon = process.env.VITE_SUPABASE_ANON_KEY;
if (url && anon) {
  assertLocalUrl(url, "VITE_SUPABASE_URL");
  const adminDb = await connectDb();
  const supabase = createClient(url, anon, { auth: { persistSession: false } });
  const email = `m8-avatar-${Date.now()}@roost-test.local`;
  const password = "TestPassword123!";
  let userId = null;

  try {
    const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({ email, password });
    assert.ifError(signUpErr);
    userId = signUpData.user?.id;
    assert.ok(userId, "temp user created");

    if (!signUpData.session) {
      await adminDb.query(
        "update auth.users set email_confirmed_at = now() where id = $1",
        [userId]
      );
      const { error: signInErr } = await supabase.auth.signInWithPassword({ email, password });
      assert.ifError(signInErr);
    }

    const okPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const ownPath = `${userId}/avatar.png`;

    const { error: okErr } = await supabase.storage
      .from("avatars")
      .upload(ownPath, okPng, { contentType: "image/png", upsert: true });
    assert.ifError(okErr);

    const { error: otherErr } = await supabase.storage
      .from("avatars")
      .upload(`${USERS.alice}/spoof.png`, okPng, { contentType: "image/png" });
    assert.ok(otherErr, "Storage API must reject upload to another user's folder");

    const oversize = new Uint8Array(2097153); // 2MB + 1 byte
    const { error: sizeErr } = await supabase.storage
      .from("avatars")
      .upload(`${userId}/big.png`, oversize, { contentType: "image/png" });
    assert.ok(sizeErr, "Storage API must reject oversize > 2MB");

    const { error: mimeErr } = await supabase.storage
      .from("avatars")
      .upload(`${userId}/bad.txt`, new TextEncoder().encode("hi"), { contentType: "text/plain" });
    assert.ok(mimeErr, "Storage API must reject disallowed MIME type");

    await supabase.storage.from("avatars").remove([ownPath]);
  } finally {
    if (userId) {
      await adminDb.query("delete from storage.objects where bucket_id = 'avatars' and owner = $1", [userId]).catch(() => {});
      await adminDb.query("delete from auth.users where id = $1", [userId]).catch(() => {});
    }
    await adminDb.end();
  }
}

console.log("All M8 avatars bucket, RLS & Storage API checks passed (cleaned up).");
