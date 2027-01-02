// Run with the local Supabase DB URL, API URL and anon key used by the RLS runner.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { connectDb } from "./db-common.mjs";
import { withStorageUser } from "./storage-test-user.mjs";

const db = await connectDb();
try {
  await withStorageUser(async ({ supabase, userId }) => {
    const team = randomUUID();
    try {
      await db.query(`insert into teams(id,name,slug,join_code,created_by)
        values ($1,'RPC timer',$2,generate_join_code(),$3)`, [team, "rpc-" + team.slice(0, 12), userId]);
      await db.query("insert into team_members(team_id,user_id,role) values($1,$2,'admin')", [team, userId]);
      const rpc = async (name, args) => {
        const { data, error } = await supabase.rpc(name, args);
        assert.ifError(error);
        return data;
      };
      for (const kind of ["legacy", "sequence", "offline"]) {
        const id = randomUUID();
        const args = { p_session_id: id };
        const row = await rpc("start_session", { ...args, p_team_id: team, p_subject: "Math" });
        assert.equal(row.session_id, id);
        assert.equal((await rpc("get_active_session", {})).team_id, team);
        assert.equal((await rpc("heartbeat_session", args)).session_id, id);
        if (kind === "sequence") {
          const paused = await rpc("take_break", { ...args, p_expected_seq: row.seq });
          const stale = await supabase.rpc("stop_session", { ...args, p_expected_seq: row.seq });
          assert.equal(stale.error?.code, "22023");
          const resumed = await rpc("resume_session", { ...args, p_expected_seq: paused.seq });
          args.p_expected_seq = resumed.seq;
        }
        if (kind === "offline") {
          const { rows } = await db.query("select clock_timestamp()::text as stamp");
          args.p_offline_at = rows[0].stamp;
        }
        for (let i = 0; i < 2; i++) assert.equal(await rpc("stop_session", args), id);
        assert.equal((await rpc("get_active_session", {}))?.session_id ?? null, null);
        const { rows } = await db.query(`select s.ended_at=e.occurred_at as matches,
          ($2::timestamptz is null or s.ended_at=$2) as offline_time
          from study_sessions s join session_events e on e.session_id=s.id
          where s.id=$1 and e.event_type='stop'`, [id, args.p_offline_at ?? null]);
        assert.deepEqual(rows, [{ matches: true, offline_time: true }]);
        console.log("PASS Supabase stop_session", kind, "and retry");
      }
    } finally {
      await db.query("delete from teams where id=$1 and created_by=$2", [team, userId]);
    }
  });
} finally {
  await db.end();
}
