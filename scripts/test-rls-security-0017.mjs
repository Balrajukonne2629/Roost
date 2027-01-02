import { withStorageUser } from "./storage-test-user.mjs";
import assert from "node:assert/strict";
import { connectDb } from "./db-common.mjs";
import { USERS, asUser, expectThrows, seedTestUsers } from "./rls-harness.mjs";

const EVE = "55555555-5555-4555-8555-555555555555";
const CONC_U1 = "66666666-6666-4666-8666-666666666666";
const CONC_U2 = "77777777-7777-4777-8777-777777777777";

function report(name, passed, detail = "") {
  const tag = passed ? "PASS" : "FAIL";
  console.log(`[${tag}] ${name}${detail ? ` -- ${detail}` : ""}`);
  if (!passed) failures.push(`${name}: ${detail}`);
}

const failures = [];
const client = await connectDb();
try {
  await client.query("begin");
  await seedTestUsers(client);
  await client.query(
    `insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
     values ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'eve@roost-test.local', '', now(), '{"full_name":"eve"}'::jsonb, now(), now())`,
    [EVE]
  );

  // Team A: Alice (admin), Bob (member), Eve (member)
  // Team B: Carol (admin)
  // Teamless: Dave
  const teamA = await asUser(client, USERS.alice, async () => {
    const { rows } = await client.query(
      "select * from public.create_team('Team Alpha', 'sec-team-alpha')"
    );
    return rows[0];
  });
  const teamB = await asUser(client, USERS.carol, async () => {
    const { rows } = await client.query(
      "select * from public.create_team('Team Beta', 'sec-team-beta')"
    );
    return rows[0];
  });
  for (const [uid, email] of [
    [USERS.bob, "bob@roost-test.local"],
    [EVE, "eve@roost-test.local"],
  ]) {
    const req = await asUser(
      client,
      uid,
      async () => {
        const { rows } = await client.query("select * from public.request_to_join_team($1)", [
          teamA.join_code,
        ]);
        return rows[0];
      },
      { email }
    );
    await asUser(client, USERS.alice, () =>
      client.query("select public.review_join_request($1, true)", [req.id])
    );
  }

  // Seed Team A rows owned by Alice (and one task for Bob/assignee tests)
  const seeded = await asUser(client, USERS.alice, async () => {
    const ann = (
      await client.query(
        "insert into public.announcements (team_id, author_id, title, body) values ($1, $2, 'Ann', 'Body') returning id",
        [teamA.id, USERS.alice]
      )
    ).rows[0].id;
    const cal = (
      await client.query(
        "insert into public.calendar_events (team_id, creator_id, visibility, title, starts_at) values ($1, $2, 'team', 'Evt', now()) returning id",
        [teamA.id, USERS.alice]
      )
    ).rows[0].id;
    const sess = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    await client.query(
      `insert into public.study_sessions (id, user_id, team_id, subject, started_at, ended_at, focus_seconds)
       values ($1, $2, $3, 'Math', now() - interval '1 hour', now(), 3600)`,
      [sess, USERS.alice, teamA.id]
    );
    const vault = (
      await client.query(
        "insert into public.vault_items (team_id, uploader_id, kind, title, url) values ($1, $2, 'link', 'Docs', 'https://example.com') returning id",
        [teamA.id, USERS.alice]
      )
    ).rows[0].id;
    const proj = (
      await client.query(
        "insert into public.projects (team_id, created_by, name) values ($1, $2, 'Proj') returning id",
        [teamA.id, USERS.alice]
      )
    ).rows[0].id;
    const task = (
      await client.query(
        "insert into public.tasks (team_id, creator_id, scope, title) values ($1, $2, 'team', 'Alice Task') returning id",
        [teamA.id, USERS.alice]
      )
    ).rows[0].id;
    await client.query(
      "insert into public.task_assignees (task_id, user_id) values ($1, $2)",
      [task, USERS.bob]
    );
    const aliceComment = (
      await client.query(
        "insert into public.task_comments (task_id, team_id, user_id, body) values ($1, $2, $3, 'Alice note') returning id",
        [task, teamA.id, USERS.alice]
      )
    ).rows[0].id;
    return { ann, cal, sess, vault, proj, task, aliceComment };
  });

  const bobComment = await asUser(client, USERS.bob, async () => {
    return (
      await client.query(
        "insert into public.task_comments (task_id, team_id, user_id, body) values ($1, $2, $3, 'Bob note') returning id",
        [seeded.task, teamA.id, USERS.bob]
      )
    ).rows[0].id;
  });

  const bobTask = await asUser(client, USERS.bob, async () => {
    return (
      await client.query(
        "insert into public.tasks (team_id, creator_id, scope, title) values ($1, $2, 'team', 'Bob Task') returning id",
        [teamA.id, USERS.bob]
      )
    ).rows[0].id;
  });

  const check = async (name, fn) => {
    await client.query("savepoint sp_case");
    try {
      await fn();
      report(name, true);
    } catch (err) {
      report(name, false, err.message);
    } finally {
      await client.query("rollback to savepoint sp_case");
    }
  };

  // --- Item 1: UPDATE policies WITH CHECK + immutable team_id + task scope/creator guards ---
  for (const [label, sql, params] of [
    ["1a announcements team_id move denied", "update public.announcements set team_id = $1 where id = $2", [teamB.id, seeded.ann]],
    ["1b calendar_events team_id move denied", "update public.calendar_events set team_id = $1 where id = $2", [teamB.id, seeded.cal]],
    ["1c study_sessions team_id move denied", "update public.study_sessions set team_id = $1 where id = $2", [teamB.id, seeded.sess]],
    ["1d vault_items team_id move denied", "update public.vault_items set team_id = $1 where id = $2", [teamB.id, seeded.vault]],
    ["1e projects team_id move denied", "update public.projects set team_id = $1 where id = $2", [teamB.id, seeded.proj]],
    ["1f tasks team_id move denied", "update public.tasks set team_id = $1 where id = $2", [teamB.id, seeded.task]],
  ]) {
    await check(label, async () => {
      await asUser(client, USERS.alice, async () => {
        await expectThrows(
          client,
          () => client.query(sql, params),
          label,
          { code: "42501" }
        );
      });
    });
  }

  await check("1g task scope team->personal denied for assignee", async () => {
    await asUser(client, USERS.bob, async () => {
      await expectThrows(
        client,
        () => client.query("update public.tasks set scope = 'personal' where id = $1", [seeded.task]),
        "assignee cannot flip team task to personal",
        { code: "42501" }
      );
    });
  });

  await check("1h task scope team->personal denied for creator/admin", async () => {
    await asUser(client, USERS.alice, async () => {
      await expectThrows(
        client,
        () => client.query("update public.tasks set scope = 'personal' where id = $1", [seeded.task]),
        "creator/admin cannot flip team task to personal",
        { code: "42501" }
      );
    });
  });

  await check("1i task creator_id change denied for non-owner assignee", async () => {
    await asUser(client, USERS.bob, async () => {
      await expectThrows(
        client,
        () =>
          client.query("update public.tasks set creator_id = $1 where id = $2", [
            USERS.bob,
            seeded.task,
          ]),
        "assignee cannot overwrite creator_id",
        { code: "42501" }
      );
    });
  });

  await check("1j task creator_id change denied for non-owner admin", async () => {
    await asUser(client, USERS.alice, async () => {
      await expectThrows(
        client,
        () =>
          client.query("update public.tasks set creator_id = $1 where id = $2", [
            USERS.alice,
            bobTask,
          ]),
        "admin cannot overwrite creator_id on member task",
        { code: "42501" }
      );
    });
  });

  await check("1k former member cannot update study_sessions after leaving", async () => {
    const bobSess = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    await asUser(client, USERS.bob, async () => {
      await client.query(
        `insert into public.study_sessions (id, user_id, team_id, subject, started_at, ended_at, focus_seconds)
         values ($1, $2, $3, 'OS', now() - interval '1 hour', now(), 3600)`,
        [bobSess, USERS.bob, teamA.id]
      );
      await client.query("select public.leave_team()");
      await expectThrows(
        client,
        () =>
          client.query("update public.study_sessions set subject = 'OS2' where id = $1", [bobSess]),
        "former member blocked from updating session by WITH CHECK is_team_member",
        { code: "42501" }
      );
    });
  });

  // --- Item 2: profiles.email locked + accept_invite checks auth.jwt() email + auth sync ---
  await check("2a user cannot edit profiles.email directly", async () => {
    await asUser(client, USERS.dave, async () => {
      await expectThrows(
        client,
        () =>
          client.query("update public.profiles set email = 'victim@roost-test.local' where id = $1", [
            USERS.dave,
          ]),
        "profiles.email direct edit blocked",
        { code: "42501" }
      );
    });
  });

  await check("2b accept_invite ignores spoofed/stale profiles.email and checks JWT email", async () => {
    const inv = await asUser(client, USERS.alice, async () => {
      return (
        await client.query(
          "insert into public.invites (team_id, email, invited_by) values ($1, 'victim@roost-test.local', $2) returning id",
          [teamA.id, USERS.alice]
        )
      ).rows[0];
    });
    // Simulate stale/spoofed profiles.email as superuser while JWT email stays dave@roost-test.local
    await client.query("update public.profiles set email = 'victim@roost-test.local' where id = $1", [
      USERS.dave,
    ]);
    await asUser(client, USERS.dave, async () => {
      await expectThrows(
        client,
        () => client.query("select public.accept_invite($1)", [inv.id]),
        "accept_invite must reject mismatched JWT email",
        { message: /Not your invite/i }
      );
    });
  });

  await check("2c accept_invite matches JWT email case-insensitively", async () => {
    const inv = await asUser(client, USERS.alice, async () => {
      return (
        await client.query(
          "insert into public.invites (team_id, email, invited_by) values ($1, 'Dave@Roost-Test.Local', $2) returning id",
          [teamA.id, USERS.alice]
        )
      ).rows[0];
    });
    await asUser(
      client,
      USERS.dave,
      async () => {
        await client.query("select public.accept_invite($1)", [inv.id]);
        const { rows } = await client.query("select id from public.teams");
        assert.deepEqual(rows.map((r) => r.id), [teamA.id]);
      },
      { email: "DAVE@roost-test.local" }
    );
  });

  await check("2d auth.users email update syncs to public.profiles.email", async () => {
    await client.query("update auth.users set email = 'dave-new@roost-test.local' where id = $1", [
      USERS.dave,
    ]);
    const { rows } = await client.query("select email from public.profiles where id = $1", [
      USERS.dave,
    ]);
    assert.equal(rows[0]?.email, "dave-new@roost-test.local");
  });

  // --- Item 3: soft_delete_team frees all members ---
  await check("3a soft_delete_team removes team_members so last admin can create/join new team", async () => {
    await asUser(client, USERS.carol, async () => {
      await client.query("select public.soft_delete_team($1, 'Team Beta')", [teamB.id]);
    });
    const { rows: leftMembers } = await client.query(
      "select user_id from public.team_members where team_id = $1",
      [teamB.id]
    );
    assert.equal(leftMembers.length, 0, "soft_delete_team must remove team_members rows");
    await asUser(client, USERS.carol, async () => {
      const { rows } = await client.query(
        "select * from public.create_team('Team Gamma', 'sec-team-gamma')"
      );
      assert.equal(rows[0]?.slug, "sec-team-gamma");
    });
  });

  // --- Item 19: task_comments & task_assignees authorization ---
  await check("19a non-author member cannot edit or delete another member's comment", async () => {
    await asUser(
      client,
      EVE,
      async () => {
        await client.query("savepoint sp_19a_upd");
        let updRowCount = 0;
        let updErr = null;
        try {
          const upd = await client.query(
            "update public.task_comments set body = 'Tampered' where id = $1 returning id",
            [seeded.aliceComment]
          );
          updRowCount = upd.rowCount;
        } catch (err) {
          updErr = err;
          await client.query("rollback to savepoint sp_19a_upd");
        }
        assert.equal(updErr, null, `expected 0-row denial on UPDATE, got ${updErr?.code}: ${updErr?.message}`);
        assert.equal(updRowCount, 0, "member must not edit another's comment");
        const del = await client.query(
          "delete from public.task_comments where id = $1 returning id",
          [seeded.aliceComment]
        );
        assert.equal(del.rowCount, 0, "member must not delete another's comment");
      },
      { email: "eve@roost-test.local" }
    );
  });

  await check("19b admin can delete team comment but cannot edit another member's comment", async () => {
    await asUser(client, USERS.alice, async () => {
      await client.query("savepoint sp_19b_upd");
      let updRowCount = 0;
      let updErr = null;
      try {
        const upd = await client.query(
          "update public.task_comments set body = 'Edited by admin' where id = $1 returning id",
          [bobComment]
        );
        updRowCount = upd.rowCount;
      } catch (err) {
        updErr = err;
        await client.query("rollback to savepoint sp_19b_upd");
      }
      assert.equal(updErr, null, `expected 0-row denial on UPDATE, got ${updErr?.code}: ${updErr?.message}`);
      assert.equal(updRowCount, 0, "admin must not edit another member's comment");
      const del = await client.query(
        "delete from public.task_comments where id = $1 returning id",
        [bobComment]
      );
      assert.equal(del.rowCount, 1, "admin may delete another member's team comment");
    });
  });

  // Also test DELETE directly (proves task_comments_team allowed non-author DELETE before 0017)
  await check("19a2 non-author member cannot delete another member's comment", async () => {
    await asUser(
      client,
      EVE,
      async () => {
        const del = await client.query(
          "delete from public.task_comments where id = $1 returning id",
          [seeded.aliceComment]
        );
        assert.equal(del.rowCount, 0, "member must not delete another's comment");
      },
      { email: "eve@roost-test.local" }
    );
  });

  // Also test blind UPDATE (no WHERE) on announcements -> fails only if UPDATE WITH CHECK / trigger blocks it
  await check("1a2 announcements blind update team_id move denied", async () => {
    await asUser(client, USERS.alice, async () => {
      await expectThrows(
        client,
        () => client.query("update public.announcements set team_id = $1", [teamB.id]),
        "blind update announcements team_id move denied",
        { code: "42501" }
      );
    });
  });

  // --- Item 19c: author edit/delete ---
  await check("19c author can edit and delete own comment", async () => {
    await asUser(client, USERS.bob, async () => {
      const upd = await client.query(
        "update public.task_comments set body = 'Bob edited' where id = $1 returning body",
        [bobComment]
      );
      assert.equal(upd.rows[0]?.body, "Bob edited");
      const del = await client.query(
        "delete from public.task_comments where id = $1 returning id",
        [bobComment]
      );
      assert.equal(del.rowCount, 1);
    });
  });

  await check("19d unrelated team member cannot self-assign onto another's team task", async () => {
    await asUser(
      client,
      EVE,
      async () => {
        await expectThrows(
          client,
          () =>
            client.query("insert into public.task_assignees (task_id, user_id) values ($1, $2)", [
              seeded.task,
              EVE,
            ]),
          "unrelated member cannot self-assign onto team task",
          { code: "42501" }
        );
      },
      { email: "eve@roost-test.local" }
    );
  });

  await check("19e existing assignee can manage assignees on team task", async () => {
    await asUser(client, USERS.bob, async () => {
      const ins = await client.query(
        "insert into public.task_assignees (task_id, user_id) values ($1, $2) returning user_id",
        [seeded.task, EVE]
      );
      assert.equal(ins.rowCount, 1);
      const del = await client.query(
        "delete from public.task_assignees where task_id = $1 and user_id = $2 returning user_id",
        [seeded.task, EVE]
      );
      assert.equal(del.rowCount, 1);
    });
  });

  // --- Item 20: accept_invite requires teams.deleted_at IS NULL ---
  await check("20a accept_invite rejects invite for soft-deleted team", async () => {
    const inv = await asUser(client, USERS.carol, async () => {
      const r = (
        await client.query(
          "insert into public.invites (team_id, email, invited_by) values ($1, 'dave@roost-test.local', $2) returning id",
          [teamB.id, USERS.carol]
        )
      ).rows[0];
      await client.query("select public.soft_delete_team($1, 'Team Beta')", [teamB.id]);
      return r;
    });
    await asUser(client, USERS.dave, async () => {
      await expectThrows(
        client,
        () => client.query("select public.accept_invite($1)", [inv.id]),
        "accept_invite must reject soft-deleted team",
        { message: /Team not found/i }
      );
    });
  });

  // --- Item 22: roost-vault safe uuid parse (no 22P02) ---
  const invalidPaths = [
    "not-a-uuid/alice/file.png",
    "------------------------------------/alice/file.png",
    "root.png",
  ];
  await check("22a roost-vault non-UUID folder denies instead of throwing 22P02", async () => {
    await asUser(client, USERS.alice, async () => {
      for (const badPath of invalidPaths) {
        const sel = await client.query(
          "select id from storage.objects where bucket_id = 'roost-vault' and name = $1",
          [badPath]
        );
        assert.equal(sel.rowCount, 0, `SELECT must return 0 for ${badPath}`);
        await expectThrows(
          client,
          () =>
            client.query(
              "insert into storage.objects (bucket_id, name, owner) values ('roost-vault', $1, $2)",
              [badPath, USERS.alice]
            ),
          `INSERT must deny with 42501 for ${badPath}`,
          { code: "42501" }
        );
      }
    });
    await withStorageUser(async ({ supabase, userId, url, anon, token }) => {
      const vault = supabase.storage.from("roost-vault");
      for (const path of invalidPaths) {
        const { data, error } = await vault.remove([path]);
        assert.ifError(error);
        assert.deepEqual(data, [], `Storage DELETE must return 0 for ${path}`);
      }

      // Use the real owner folder so only the team segment is malformed.
      const path = `not-a-uuid/${userId}/file.png`;
      const upload = await fetch(`${url}/storage/v1/object/roost-vault/${path}`, {
        method: "POST",
        headers: { apikey: anon, Authorization: `Bearer ${token}`, "Content-Type": "image/png" },
        body: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      });
      if (upload.ok) {
        const { error } = await vault.remove([path]);
        assert.ifError(error);
      }
      const result = await upload.json();
      console.log(`Vault JWT upload: HTTP ${upload.status}, Storage status ${result.statusCode}`);
      // Storage v1 wraps a 403 RLS denial in HTTP 400 by default.
      assert.ok([400, 403].includes(upload.status), "Expected a client-side denial");
      assert.equal(String(result.statusCode), "403");
      assert.match(result.message, /row.level security/i);
      assert.doesNotMatch(JSON.stringify(result), /22P02|invalid input syntax/i);
      const stored = await client.query(
        "select id from storage.objects where bucket_id = 'roost-vault' and name = $1",
        [path]
      );
      assert.equal(stored.rowCount, 0, "Denied upload must not create an object");
    });
  });

  await client.query("rollback");
} finally {
  await client.query("rollback").catch(() => {});
  await client.end();
}

// --- Item 21: Concurrent last-admin lock test (requires 2 real committed connections) ---
const setup = await connectDb();
const c1 = await connectDb();
const c2 = await connectDb();
let concTeamId = null;
try {
  for (const [id, email] of [
    [CONC_U1, "conc1@roost-test.local"],
    [CONC_U2, "conc2@roost-test.local"],
  ]) {
    await setup.query(
      `insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
       values ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $2, '', now(), '{"full_name":"conc"}'::jsonb, now(), now())
       on conflict (id) do nothing`,
      [id, email]
    );
  }
  await setup.query("begin");
  const t = await asUser(
    setup,
    CONC_U1,
    async () =>
      (await setup.query("select * from public.create_team('Conc Team', 'sec-conc-team')")).rows[0],
    { email: "conc1@roost-test.local" }
  );
  concTeamId = t.id;
  await setup.query(
    "insert into public.team_members (team_id, user_id, role) values ($1, $2, 'admin')",
    [concTeamId, CONC_U2]
  );
  await setup.query("commit");

  // Run 2 concurrent mutual demotions — lock on team row must serialize so exactly 1 succeeds
  const runInTx = async (conn, userId, email, fn) => {
    await conn.query("begin");
    try {
      const res = await asUser(conn, userId, fn, { email });
      await conn.query("commit");
      return { ok: true, res };
    } catch (err) {
      await conn.query("rollback").catch(() => {});
      return { ok: false, err };
    }
  };

  const [r1, r2] = await Promise.all([
    runInTx(c1, CONC_U1, "conc1@roost-test.local", () =>
      c1.query("select public.set_member_role($1, $2, 'member')", [concTeamId, CONC_U2])
    ),
    runInTx(c2, CONC_U2, "conc2@roost-test.local", () =>
      c2.query("select public.set_member_role($1, $2, 'member')", [concTeamId, CONC_U1])
    ),
  ]);
  const demoteOk = [r1, r2].filter((r) => r.ok).length;
  const { rows: adminsAfterDemote } = await setup.query(
    "select count(*)::int as c from public.team_members where team_id = $1 and role = 'admin'",
    [concTeamId]
  );
  if (demoteOk === 1 && adminsAfterDemote[0].c === 1) {
    report("21a concurrent set_member_role leaves 1 admin", true);
  } else {
    report(
      "21a concurrent set_member_role leaves 1 admin",
      false,
      `succeeded=${demoteOk}, adminsRemaining=${adminsAfterDemote[0].c}`
    );
  }

  // Restore both to admin, then test concurrent leave_team()
  await setup.query("update public.team_members set role = 'admin' where team_id = $1", [
    concTeamId,
  ]);
  const [l1, l2] = await Promise.all([
    runInTx(c1, CONC_U1, "conc1@roost-test.local", () => c1.query("select public.leave_team()")),
    runInTx(c2, CONC_U2, "conc2@roost-test.local", () => c2.query("select public.leave_team()")),
  ]);
  const leaveOk = [l1, l2].filter((r) => r.ok).length;
  const { rows: adminsAfterLeave } = await setup.query(
    "select count(*)::int as c from public.team_members where team_id = $1 and role = 'admin'",
    [concTeamId]
  );
  if (leaveOk === 1 && adminsAfterLeave[0].c === 1) {
    report("21b concurrent leave_team leaves 1 admin", true);
  } else {
    report(
      "21b concurrent leave_team leaves 1 admin",
      false,
      `succeeded=${leaveOk}, adminsRemaining=${adminsAfterLeave[0].c}`
    );
  }

  // Also check migration RPC definition locks team row FOR UPDATE for remove_team_member
  const { rows: removeSrc } = await setup.query(
    "select prosrc from pg_proc where proname = 'remove_team_member' and pronamespace = 'public'::regnamespace"
  );
  if (/for\s+update/i.test(removeSrc[0]?.prosrc ?? "")) {
    report("21c remove_team_member locks team row FOR UPDATE", true);
  } else {
    report("21c remove_team_member locks team row FOR UPDATE", false, "missing FOR UPDATE");
  }
} finally {
  if (concTeamId) {
    await setup.query("delete from public.teams where id = $1", [concTeamId]).catch(() => {});
  }
  await setup.query("delete from auth.users where id in ($1, $2)", [CONC_U1, CONC_U2]).catch(() => {});
  await setup.end();
  await c1.end();
  await c2.end();
}

if (failures.length > 0) {
  console.error(`\n${failures.length} security check(s) FAILED.`);
  process.exit(1);
}
console.log("\nAll 0017 security hardening RLS & concurrency checks passed (cleaned up).");
