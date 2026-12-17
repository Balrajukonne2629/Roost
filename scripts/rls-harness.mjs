import assert from "node:assert/strict";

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

export async function asUser(client, userId, fn) {
  await client.query("set local role authenticated");
  await client.query("select set_config('request.jwt.claims', $1, true)", [
    JSON.stringify({ sub: userId, role: "authenticated" }),
  ]);
  try {
    return await fn();
  } finally {
    await client.query("reset role");
    await client.query("select set_config('request.jwt.claims', '', true)");
  }
}

export async function expectThrows(client, fn, label) {
  await client.query("savepoint sp_err");
  let threw = false;
  try {
    await fn();
  } catch {
    threw = true;
  } finally {
    await client.query("rollback to savepoint sp_err");
  }
  assert.equal(threw, true, `Expected failure for: ${label}`);
}
