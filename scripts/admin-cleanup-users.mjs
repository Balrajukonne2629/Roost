import { createClient } from "@supabase/supabase-js";
import readline from "node:readline";

const SUPABASE_URL = "https://zlnruelangdlcvytzuxa.supabase.co";
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SERVICE_ROLE_KEY || SERVICE_ROLE_KEY.trim() === "") {
  console.error("\n❌ ERROR: SUPABASE_SERVICE_ROLE_KEY is not set in your current environment.");
  console.error("Please set it in PowerShell before running this script:");
  console.error('  $env:SUPABASE_SERVICE_ROLE_KEY = "your-service-role-secret-key"\n');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function ask(rl, query) {
  return new Promise((resolve) => rl.question(query, resolve));
}

async function main() {
  console.log("\n================================================================================");
  console.log("       ROOST ADMIN — TEST & DUPLICATE AUTH USER CLEANUP TOOL                    ");
  console.log("================================================================================\n");
  console.log("Fetching users from Supabase Auth & Profiles...\n");

  const { data: { users }, error } = await supabase.auth.admin.listUsers();
  if (error) {
    console.error("❌ Failed to list users via Admin API:", error.message);
    process.exit(1);
  }

  // Fetch profiles to inspect avatar and display names
  const { data: profiles } = await supabase.from("profiles").select("id, full_name, avatar_url, updated_at");
  const profileMap = new Map((profiles || []).map((p) => [p.id, p]));

  console.log("-------------------------------------------------------------------------------------------------------------");
  console.log(
    "#".padEnd(4) +
    "USER ID".padEnd(38) +
    "EMAIL".padEnd(38) +
    "NAME / PROFILE".padEnd(20) +
    "CREATED AT"
  );
  console.log("-------------------------------------------------------------------------------------------------------------");

  users.forEach((u, idx) => {
    const prof = profileMap.get(u.id);
    const name = prof?.full_name || u.user_metadata?.full_name || u.user_metadata?.name || "—";
    const avatar = prof?.avatar_url || u.user_metadata?.avatar_url ? "(has avatar)" : "(no avatar)";
    const displayName = `${name} ${avatar}`.slice(0, 19);
    const createdStr = u.created_at ? new Date(u.created_at).toLocaleString() : "—";

    const isCandidate =
      u.email?.startsWith("test_live_verify_") ||
      (name.toLowerCase().includes("balraju") && !prof?.avatar_url);

    const flag = isCandidate ? " [TARGET]" : "         ";
    console.log(
      `${String(idx + 1).padEnd(4)}${u.id.padEnd(38)}${(u.email || "—").padEnd(38)}${displayName.padEnd(20)}${createdStr}${flag}`
    );
  });
  console.log("-------------------------------------------------------------------------------------------------------------\n");

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  try {
    const selection = await ask(
      rl,
      "Enter the row number(s) or User ID(s) to delete (comma-separated, e.g. 1, 2), or 'q' to quit: "
    );

    if (!selection || selection.trim().toLowerCase() === "q") {
      console.log("\nOperation cancelled. No accounts were modified.\n");
      return;
    }

    const tokens = selection.split(",").map((s) => s.trim()).filter(Boolean);
    const toDelete = [];

    for (const token of tokens) {
      const num = parseInt(token, 10);
      if (!isNaN(num) && num >= 1 && num <= users.length) {
        toDelete.push(users[num - 1]);
      } else {
        const match = users.find((u) => u.id === token);
        if (match) toDelete.push(match);
      }
    }

    if (toDelete.length === 0) {
      console.log("\n❌ No valid users selected. Exiting.\n");
      return;
    }

    console.log("\n⚠️  CONFIRMATION: You are about to permanently delete the following accounts:");
    toDelete.forEach((u) => {
      const prof = profileMap.get(u.id);
      const name = prof?.full_name || u.user_metadata?.full_name || "—";
      console.log(`  • ID: ${u.id} | Email: ${u.email} | Name: ${name} | Created: ${u.created_at}`);
    });

    const confirmation = await ask(
      rl,
      "\nType 'DELETE' in all caps to confirm and delete these accounts, or anything else to abort: "
    );

    if (confirmation.trim() !== "DELETE") {
      console.log("\nDeletion aborted. No changes made.\n");
      return;
    }

    console.log("\nProcessing deletions...");
    for (const u of toDelete) {
      console.log(`\n• Cleaning up linked records for user ${u.id} (${u.email})...`);
      await supabase.from("study_sessions").delete().eq("user_id", u.id);
      await supabase.from("todos").delete().eq("creator_id", u.id);
      await supabase.from("live_sessions").delete().eq("user_id", u.id);
      await supabase.from("profiles").delete().eq("id", u.id);

      const { error: delErr } = await supabase.auth.admin.deleteUser(u.id);
      if (delErr) {
        console.error(`  ❌ Failed to delete auth user ${u.id}:`, delErr.message);
      } else {
        console.log(`  ✅ Successfully deleted auth user ${u.id}`);
      }
    }

    console.log("\n================================================================================");
    console.log("       CLEANUP COMPLETED SUCCESSFULLY!                                          ");
    console.log("================================================================================\n");
  } finally {
    rl.close();
  }
}

main().catch((err) => {
  console.error("\n❌ Unexpected error:", err);
  process.exit(1);
});
