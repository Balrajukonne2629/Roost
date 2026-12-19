import assert from "node:assert/strict";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export function assertLocalUrl(rawUrl, label = "URL") {
  if (process.env.ALLOW_REMOTE === "1") return rawUrl;
  if (!rawUrl || !rawUrl.trim()) {
    throw new Error(
      `Refusing to run without explicit ${label} (never reads live .env silently). Set a localhost URL or ALLOW_REMOTE=1.`
    );
  }
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid ${label}: ${rawUrl}`);
  }
  if (!LOCAL_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(
      `Refusing to run against non-local ${label} host "${parsed.hostname}". Use localhost/127.0.0.1 or set ALLOW_REMOTE=1.`
    );
  }
  return rawUrl;
}

// Guard on import so no RLS test script silently loads live .env creds.
assertLocalUrl(process.env.SUPABASE_DB_URL, "SUPABASE_DB_URL");

export const USERS = {
  alice: "11111111-1111-4111-8111-111111111111",
  bob: "22222222-2222-4222-8222-222222222222",
  carol: "33333333-3333-4333-8333-333333333333",
  dave: "44444444-4444-4444-8444-444444444444",
};

export async function seedTestUsers(client) {
  for (const [name, id] of Object.entries(USERS)) {
    await client.query(
      `insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
       values ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $2, '', now(), $3, now(), now())`,
      [id, `${name}@roost-test.local`, JSON.stringify({ full_name: name })]
    );
  }
}

const USER_EMAILS = Object.fromEntries(
  Object.entries(USERS).map(([name, id]) => [id, `${name}@roost-test.local`])
);

export async function asUser(client, userId, fn, extraClaims = {}) {
  const email = USER_EMAILS[userId];
  const claims = {
    sub: userId,
    role: "authenticated",
    ...(email ? { email } : {}),
    ...extraClaims,
  };
  await client.query("set local role authenticated");
  await client.query("select set_config('request.jwt.claims', $1, true)", [
    JSON.stringify(claims),
  ]);
  try {
    return await fn();
  } finally {
    await client.query("reset role");
    await client.query("select set_config('request.jwt.claims', '', true)");
  }
}

export async function expectThrows(client, fn, label, expected = {}) {
  await client.query("savepoint sp_err");
  let caught = null;
  try {
    await fn();
  } catch (err) {
    caught = err;
  } finally {
    await client.query("rollback to savepoint sp_err");
  }
  assert.ok(caught, `Expected failure for: ${label}`);
  if (expected.code) {
    assert.equal(
      caught.code,
      expected.code,
      `Expected SQLSTATE ${expected.code} for "${label}", got ${caught.code}: ${caught.message}`
    );
  }
  if (expected.message) {
    const ok =
      expected.message instanceof RegExp
        ? expected.message.test(caught.message)
        : caught.message.includes(expected.message);
    assert.equal(
      ok,
      true,
      `Expected error matching ${expected.message} for "${label}", got: ${caught.message}`
    );
  }
  return caught;
}
