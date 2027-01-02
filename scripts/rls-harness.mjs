import assert from "node:assert/strict";

import { localTargets } from "./local-targets.mjs";

localTargets(process.env.SUPABASE_DB_URL, process.env.VITE_SUPABASE_URL);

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

// A denied SELECT can stop at table privileges or reach RLS and return no rows.
export async function expectNoRead(client, sql, table) {
  await client.query("savepoint private_read");
  try {
    const { rows } = await client.query(sql);
    assert.deepEqual(rows, [], "Unexpected visible rows in " + table);
  } catch (error) {
    await client.query("rollback to private_read");
    assert.equal(error.code, "42501");
    assert.match(error.message, new RegExp("permission denied for table " + table + "$"));
  } finally {
    await client.query("release private_read");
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
