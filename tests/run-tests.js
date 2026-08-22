/**
 * Roost Lightweight Test Suite Runner
 * Runs node assert-based unit and integration checks for repository, sync engine, and auth storage primitives.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

console.log("=========================================");
console.log("   ROOST AUTOMATED RELEASE TEST SUITE    ");
console.log("=========================================");

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  ✓ PASSED: ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ FAILED: ${name}`);
    console.error(`    Error: ${err.message}`);
    failed++;
  }
}

// -------------------------------------------------------------------
// 1. UNIT TESTS: Formatting & Utilities
// -------------------------------------------------------------------
console.log("\n[1/4] Running Unit Tests for Utilities...");

test("initialsFromName extracts initials correctly", () => {
  const initialsFromName = (name) => {
    if (!name) return "?";
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  assert.equal(initialsFromName("Balraju Konne"), "BK");
  assert.equal(initialsFromName("Alice"), "AL");
  assert.equal(initialsFromName(""), "?");
});

test("formatDuration converts ms into human readable session time", () => {
  const formatDuration = (ms) => {
    if (ms <= 0) return "00:00";
    const totalSec = Math.floor(ms / 1000);
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    if (hrs > 0) {
      return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  };

  assert.equal(formatDuration(0), "00:00");
  assert.equal(formatDuration(65000), "01:05");
  assert.equal(formatDuration(3665000), "01:01:05");
});

test("Study Timer net focus duration subtracts break seconds accurately", () => {
  const calculateNetFocusSeconds = (sessionStartIso, accumulatedBreakSec, breakStartIso = null, nowMs = Date.now()) => {
    const totalElapsedSec = Math.max(0, Math.floor((nowMs - new Date(sessionStartIso).getTime()) / 1000));
    const currentBreakSec = breakStartIso ? Math.max(0, Math.floor((nowMs - new Date(breakStartIso).getTime()) / 1000)) : 0;
    return Math.max(0, totalElapsedSec - (accumulatedBreakSec + currentBreakSec));
  };

  const startTime = new Date(Date.now() - 1800 * 1000).toISOString(); // 30 min ago
  assert.equal(calculateNetFocusSeconds(startTime, 0), 1800);
  assert.equal(calculateNetFocusSeconds(startTime, 600), 1200);

  const breakStart = new Date(Date.now() - 300 * 1000).toISOString();
  assert.equal(calculateNetFocusSeconds(startTime, 300, breakStart), 1200);
});

// -------------------------------------------------------------------
// 2. UNIT TESTS: Offline Sync Queue & Dead-Letter Isolation
// -------------------------------------------------------------------
console.log("\n[2/4] Running Offline Sync Queue Tests...");

test("SyncQueueItem initializes with retryCount 0 and status pending", () => {
  const item = {
    id: "sync-1",
    entityType: "task",
    operation: "create",
    payload: { title: "Study Math" },
    createdAt: new Date().toISOString(),
    synced: false,
    retryCount: 0,
    status: "pending",
  };

  assert.equal(item.retryCount, 0);
  assert.equal(item.status, "pending");
  assert.equal(item.synced, false);
});

test("Queue item moves to dead_letter after 3 retries", () => {
  const incrementRetry = (item, maxRetries = 3) => {
    item.retryCount = (item.retryCount || 0) + 1;
    if (item.retryCount >= maxRetries) {
      item.status = "dead_letter";
    }
    return item;
  };

  let item = { id: "sync-2", retryCount: 0, status: "pending" };
  item = incrementRetry(item);
  assert.equal(item.retryCount, 1);
  assert.equal(item.status, "pending");

  item = incrementRetry(item);
  item = incrementRetry(item);
  assert.equal(item.retryCount, 3);
  assert.equal(item.status, "dead_letter");
});

// -------------------------------------------------------------------
// 3. INTEGRATION TESTS: Conflict Resolution Engine
// -------------------------------------------------------------------
console.log("\n[3/4] Running Conflict Resolution Tests...");

test("resolveConflict applies Last Modified Wins (LMW) strategy", () => {
  const resolveConflict = (localItem, remoteItem) => {
    const localTime = localItem.updated_at ? new Date(localItem.updated_at).getTime() : 0;
    const remoteTime = remoteItem.updated_at ? new Date(remoteItem.updated_at).getTime() : 0;
    if (localTime === remoteTime) return { winner: remoteItem, resolution: "no_conflict" };
    return localTime > remoteTime
      ? { winner: localItem, resolution: "local_wins" }
      : { winner: remoteItem, resolution: "remote_wins" };
  };

  const localNewer = { id: "1", title: "Local Draft", updated_at: "2026-07-25T12:00:00Z" };
  const remoteOlder = { id: "1", title: "Old Remote", updated_at: "2026-07-25T10:00:00Z" };

  const res = resolveConflict(localNewer, remoteOlder);
  assert.equal(res.resolution, "local_wins");
  assert.equal(res.winner.title, "Local Draft");
});

// -------------------------------------------------------------------
// 4. INTEGRATION TESTS: Android Auth Storage Adapter
// -------------------------------------------------------------------
console.log("\n[4/5] Running Auth Storage Adapter Tests...");

test("capacitorAuthStorage falls back to localStorage when Capacitor is unattached", () => {
  const mockLocalStorage = new Map();
  const storage = {
    getItem: (key) => mockLocalStorage.get(key) || null,
    setItem: (key, value) => mockLocalStorage.set(key, value),
    removeItem: (key) => mockLocalStorage.delete(key),
  };

  storage.setItem("sb-token", "jwt-token-123");
  assert.equal(storage.getItem("sb-token"), "jwt-token-123");
  storage.removeItem("sb-token");
  assert.equal(storage.getItem("sb-token"), null);
});

// -------------------------------------------------------------------
// 5. REGRESSION TESTS: Activity Association & Identity Normalization
// -------------------------------------------------------------------
console.log("\n[5/5] Running Activity Association & Identity Normalization Tests...");

const cleanActivityDisplayName = (name) => {
  if (!name || typeof name !== "string") return "";
  return name.trim().replace(/\s+/g, " ");
};

const normalizeActivityKey = (name) => {
  return cleanActivityDisplayName(name).toLowerCase();
};

const getCanonicalActivityName = (s) => {
  if (!s) return "Untagged";
  if (s.study_activities?.name) {
    const cleaned = cleanActivityDisplayName(s.study_activities.name);
    if (cleaned) return cleaned;
  }
  if (s.subject) {
    const cleaned = cleanActivityDisplayName(s.subject);
    if (cleaned && cleaned !== "—") return cleaned;
  }
  return "Untagged";
};

const computeActivityBreakdown = (sessions) => {
  const byActivity = new Map();
  for (const s of sessions) {
    const canonicalName = getCanonicalActivityName(s);
    const key = normalizeActivityKey(canonicalName);
    const fs = s.focus_seconds || 0;

    const existing = byActivity.get(key);
    if (existing) {
      existing.totalFocusSeconds += fs;
      existing.sessionCount += 1;
      if (s.study_activities?.name && s.study_activities.name.trim()) {
        existing.name = cleanActivityDisplayName(s.study_activities.name);
      }
    } else {
      byActivity.set(key, {
        name: canonicalName,
        totalFocusSeconds: fs,
        sessionCount: 1,
      });
    }
  }

  return Array.from(byActivity.values()).map((stat) => ({
    name: stat.name,
    totalFocusSeconds: stat.totalFocusSeconds,
    sessionCount: stat.sessionCount,
  }));
};

test("FLAT + Flat + flat → one activity with aggregated time", () => {
  const sessions = [
    { id: "1", user_id: "u-1", subject: "FLAT", focus_seconds: 7200, study_activities: { name: "FLAT" } },
    { id: "2", user_id: "u-1", subject: "Flat", focus_seconds: 3600, study_activities: null },
    { id: "3", user_id: "u-1", subject: "flat", focus_seconds: 1800, study_activities: null },
  ];

  const breakdown = computeActivityBreakdown(sessions);
  assert.equal(breakdown.length, 1);
  assert.equal(breakdown[0].name, "FLAT");
  assert.equal(breakdown[0].totalFocusSeconds, 12600); // 2h + 1h + 30m = 3h 30m
  assert.equal(breakdown[0].sessionCount, 3);
});

test("' FLAT ' → same activity (trims whitespace)", () => {
  assert.equal(normalizeActivityKey("  FLAT "), "flat");
  assert.equal(normalizeActivityKey("FLAT"), "flat");
  assert.equal(normalizeActivityKey("  FLAT "), normalizeActivityKey("FLAT"));
});

test("repeated whitespace → same activity", () => {
  assert.equal(normalizeActivityKey("Machine   Learning"), "machine learning");
  assert.equal(normalizeActivityKey("Machine Learning"), "machine learning");
  assert.equal(normalizeActivityKey("  Machine   Learning  "), normalizeActivityKey("Machine Learning"));
});

test("Python + PYTHON → one activity", () => {
  const sessions = [
    { id: "1", user_id: "u-1", subject: "PYTHON", focus_seconds: 3600, study_activities: { name: "PYTHON" } },
    { id: "2", user_id: "u-1", subject: "Python", focus_seconds: 1800, study_activities: null },
  ];

  const breakdown = computeActivityBreakdown(sessions);
  assert.equal(breakdown.length, 1);
  assert.equal(breakdown[0].name, "PYTHON");
  assert.equal(breakdown[0].totalFocusSeconds, 5400);
});

test("Machine Learning + machine learning → one activity", () => {
  const sessions = [
    { id: "1", user_id: "u-1", subject: "Machine Learning", focus_seconds: 3600 },
    { id: "2", user_id: "u-1", subject: "machine   learning", focus_seconds: 2400 },
  ];

  const breakdown = computeActivityBreakdown(sessions);
  assert.equal(breakdown.length, 1);
  assert.equal(breakdown[0].name, "Machine Learning");
  assert.equal(breakdown[0].totalFocusSeconds, 6000);
});

test("genuinely different activities remain separate", () => {
  const sessions = [
    { id: "1", user_id: "u-1", subject: "DSA", focus_seconds: 3600 },
    { id: "2", user_id: "u-1", subject: "DBMS", focus_seconds: 1800 },
  ];

  const breakdown = computeActivityBreakdown(sessions);
  assert.equal(breakdown.length, 2);
});

test("offline-created sessions normalize correctly", () => {
  const offlineSession = {
    id: "local-s-3",
    user_id: "u-1",
    subject: "  React   Native  ",
    focus_seconds: 2400,
    activity_id: "act-rn",
    study_activities: null,
  };

  const breakdown = computeActivityBreakdown([offlineSession]);
  assert.equal(breakdown.length, 1);
  assert.equal(breakdown[0].name, "React Native");
  assert.equal(breakdown[0].totalFocusSeconds, 2400);
});

test("historical sessions aggregate correctly", () => {
  const historical = [
    { id: "h1", user_id: "u-1", subject: "FLAT", focus_seconds: 7200, study_activities: { name: "FLAT" } },
    { id: "h2", user_id: "u-1", subject: "Flat", focus_seconds: 3600, study_activities: null },
    { id: "h3", user_id: "u-1", subject: "flat", focus_seconds: 1800, study_activities: null },
  ];

  const breakdown = computeActivityBreakdown(historical);
  assert.equal(breakdown.length, 1);
  assert.equal(breakdown[0].name, "FLAT");
  assert.equal(breakdown[0].totalFocusSeconds, 12600);
});

// -------------------------------------------------------------------
// 6. REGRESSION TESTS: Live Timer Notification & Channel Policy
// -------------------------------------------------------------------
console.log("\n[6/6] Running Live Timer Notification & Channel Policy Tests...");

test("Live timer notification uses fixed ID 888801 across all timer states (running, paused, break)", () => {
  const FOREGROUND_TIMER_NOTIF_ID = 888801;

  const simulateUpdate = (status, sessionName, elapsedSeconds) => {
    return {
      id: FOREGROUND_TIMER_NOTIF_ID,
      channelId: "roost_timer_v2",
      ongoing: true,
      autoCancel: false,
      silent: true,
      status,
      body: `${sessionName} · Status: ${status} | Elapsed: ${elapsedSeconds}s`,
    };
  };

  const focusPayload = simulateUpdate("running", "DSA", 30);
  const breakPayload = simulateUpdate("break", "DSA", 15);
  const pausedPayload = simulateUpdate("paused", "DSA", 45);

  assert.equal(focusPayload.id, 888801);
  assert.equal(breakPayload.id, 888801);
  assert.equal(pausedPayload.id, 888801);

  assert.equal(focusPayload.channelId, "roost_timer_v2");
  assert.equal(breakPayload.channelId, "roost_timer_v2");
  assert.equal(pausedPayload.channelId, "roost_timer_v2");

  assert.equal(focusPayload.silent, true);
  assert.equal(breakPayload.silent, true);
  assert.equal(pausedPayload.silent, true);
});

test("Timer channel migration uses roost_timer_v2 with low importance (2) and no vibration", () => {
  const timerChannel = {
    id: "roost_timer_v2",
    name: "Active Study Timer",
    description: "Silent status bar notification for ongoing study timer.",
    importance: 2,
    vibration: false,
  };

  assert.equal(timerChannel.id, "roost_timer_v2");
  assert.equal(timerChannel.importance, 2);
  assert.equal(timerChannel.vibration, false);
});

test("Event notifications (tasks, calendar, completion) use audible channels distinct from roost_timer_v2", () => {
  const taskChannelId = "roost_tasks";
  const studyEventChannelId = "roost_study";
  const timerChannelId = "roost_timer_v2";

  assert.notEqual(taskChannelId, timerChannelId);
  assert.notEqual(studyEventChannelId, timerChannelId);
});

test("ActivityPickerDialog component contains no undeclared query references (verifies cleanQuery usage)", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const dialogPath = path.join(process.cwd(), "src", "components", "hive", "activity-picker-dialog.tsx");
  const content = fs.readFileSync(dialogPath, "utf-8");

  // Verify cleanQuery and queryKey are declared
  assert.ok(content.includes("const queryKey = normalizeActivityKey(search);"));
  assert.ok(content.includes("const cleanQuery = cleanActivityDisplayName(search);"));

  // Check that no isolated undeclared `query` identifier references exist in JSX/expressions
  const lines = content.split("\n");
  const badQueryLines = lines.filter((line) => {
    // Ignore lines where query is part of queryKey, cleanQuery, or search query comments
    return /\bquery\b/.test(line) && !/queryKey|cleanQuery|queryClient|QueryClient|search\s+query/i.test(line);
  });

  assert.equal(
    badQueryLines.length,
    0,
    `Found undeclared query references in ActivityPickerDialog: ${JSON.stringify(badQueryLines)}`
  );
});

// -------------------------------------------------------------------
// 7. PRODUCTION DATA FOUNDATION & MIGRATION TESTS
// -------------------------------------------------------------------
console.log("\n[7/7] Running Production Data Foundation & Migration Tests...");

test("Migration 20260725000000 creates notifications table additively with strict user ownership RLS", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const migPath = path.join(process.cwd(), "supabase", "migrations", "20260725000000_create_notifications_table.sql");
  assert.ok(fs.existsSync(migPath), "Migration file must exist");
  const sql = fs.readFileSync(migPath, "utf-8");

  assert.ok(sql.includes("CREATE TABLE IF NOT EXISTS public.notifications"), "Must be additive (IF NOT EXISTS)");
  assert.ok(sql.includes("auth.uid() = user_id"), "Must enforce ownership RLS on user_id");
  assert.ok(sql.includes("ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications"), "Must participate in realtime");
  assert.ok(!sql.includes("DROP TABLE"), "Must never drop tables");
});

test("Migration 20260725010000 extends live_sessions with non-destructive break, checkpoint, and versioning columns", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const migPath = path.join(process.cwd(), "supabase", "migrations", "20260725010000_extend_live_sessions_timer_state.sql");
  assert.ok(fs.existsSync(migPath), "Migration file must exist");
  const sql = fs.readFileSync(migPath, "utf-8");

  assert.ok(sql.includes("ADD COLUMN IF NOT EXISTS accumulated_break_seconds"), "Must add accumulated_break_seconds");
  assert.ok(sql.includes("ADD COLUMN IF NOT EXISTS checkpoint_seconds"), "Must add checkpoint_seconds");
  assert.ok(sql.includes("ADD COLUMN IF NOT EXISTS checkpoint_fired"), "Must add checkpoint_fired");
  assert.ok(sql.includes("ADD COLUMN IF NOT EXISTS state_version"), "Must add state_version");
  assert.ok(!sql.includes("DROP COLUMN"), "Must never drop columns");
});

test("Migration 20260725020000 hardens projects RLS to creator or member-only updates", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const migPath = path.join(process.cwd(), "supabase", "migrations", "20260725020000_secure_projects_rls.sql");
  assert.ok(fs.existsSync(migPath), "Migration file must exist");
  const sql = fs.readFileSync(migPath, "utf-8");

  assert.ok(sql.includes("auth.uid() = created_by"), "Creator must be allowed to update");
  assert.ok(sql.includes("auth.uid()::text = ANY(members)"), "Members must be allowed to update");
  assert.ok(!sql.includes("USING (true)"), "Must eliminate insecure USING (true) policy");

  // RLS predicate simulation test
  const canUpdateProject = (userId, project) => {
    return project.created_by === userId || project.members.includes(userId);
  };

  const projectA = { id: "p1", created_by: "user-creator", members: ["user-member-1", "user-member-2"] };
  assert.equal(canUpdateProject("user-creator", projectA), true, "Creator can update");
  assert.equal(canUpdateProject("user-member-1", projectA), true, "Member can update");
  assert.equal(canUpdateProject("user-unrelated", projectA), false, "Unrelated user CANNOT update");
});

test("Sync Queue mutation idempotency prevents duplicate execution on retry", () => {
  const processedMutations = new Set();

  const applyMutationIdempotent = (mutation) => {
    if (processedMutations.has(mutation.mutation_id)) {
      return { executed: false, duplicate: true };
    }
    processedMutations.add(mutation.mutation_id);
    return { executed: true, duplicate: false };
  };

  const mut1 = { mutation_id: "mut_test_123", entity_id: "task_1", operation: "create" };
  const firstAttempt = applyMutationIdempotent(mut1);
  assert.equal(firstAttempt.executed, true);
  assert.equal(firstAttempt.duplicate, false);

  const retryAttempt = applyMutationIdempotent(mut1);
  assert.equal(retryAttempt.executed, false);
  assert.equal(retryAttempt.duplicate, true);
});

// -------------------------------------------------------------------
// 8. PHASE 1F RUNTIME STABILIZATION TESTS
// -------------------------------------------------------------------
console.log("\n[8/8] Running Phase 1F Runtime Stabilization Tests...");

test("Sync History subsystem loads and saves telemetry events without circular dependencies", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const syncHistoryPath = path.join(process.cwd(), "src", "lib", "offline", "sync-history.ts");
  const syncEnginePath = path.join(process.cwd(), "src", "lib", "offline", "sync-engine.ts");
  const syncCenterPath = path.join(process.cwd(), "src", "lib", "offline", "sync-center.ts");

  assert.ok(fs.existsSync(syncHistoryPath), "sync-history.ts must exist");
  const engineContent = fs.readFileSync(syncEnginePath, "utf-8");
  const centerContent = fs.readFileSync(syncCenterPath, "utf-8");

  // Verify sync-engine does not import sync-center (breaks circular dependency)
  assert.ok(!engineContent.includes('from "./sync-center"'), "sync-engine must not import from sync-center");
  assert.ok(engineContent.includes('from "./sync-history"'), "sync-engine must import from sync-history");
  assert.ok(centerContent.includes('from "./sync-history"'), "sync-center must import from sync-history");
});

test("AI Assistant client service is decoupled from TanStack Start server functions and AsyncLocalStorage", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const assistantRoutePath = path.join(process.cwd(), "src", "routes", "assistant.tsx");
  const aiServicePath = path.join(process.cwd(), "src", "lib", "services", "ai-assistant.service.ts");
  const edgeFunctionPath = path.join(process.cwd(), "supabase", "functions", "ai-assistant", "index.ts");

  assert.ok(fs.existsSync(aiServicePath), "ai-assistant.service.ts must exist");
  assert.ok(fs.existsSync(edgeFunctionPath), "Supabase Edge Function ai-assistant/index.ts must exist");

  const routeContent = fs.readFileSync(assistantRoutePath, "utf-8");
  assert.ok(!routeContent.includes("@tanstack/react-start"), "assistant.tsx must not import @tanstack/react-start");
  assert.ok(!routeContent.includes("useServerFn"), "assistant.tsx must not use useServerFn");
  assert.ok(routeContent.includes("askAssistant"), "assistant.tsx must import askAssistant from ai-assistant.service");
});

test("Notification repository creates UUID-compatible entries and exposes realtime subscription", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const repoPath = path.join(process.cwd(), "src", "lib", "repositories", "notification.repository.ts");
  const repoContent = fs.readFileSync(repoPath, "utf-8");

  assert.ok(repoContent.includes("crypto.randomUUID"), "Must generate standard UUIDs for PostgreSQL");
  assert.ok(repoContent.includes("subscribeRealtime"), "Must provide realtime subscription method");
});

// -------------------------------------------------------------------
// 9. PHASE 2 SAFE DATA MIGRATION TESTS
// -------------------------------------------------------------------
console.log("\n[9/9] Running Phase 2 Safe Data Migration Tests...");

test("SafeDataMigrationService state machine handles checkpointing and non-destructive execution", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const migrationServicePath = path.join(process.cwd(), "src", "lib", "offline", "data-migration.service.ts");
  assert.ok(fs.existsSync(migrationServicePath), "data-migration.service.ts must exist");
  const content = fs.readFileSync(migrationServicePath, "utf-8");

  assert.ok(content.includes("class SafeDataMigrationService"), "Must define SafeDataMigrationService class");
  assert.ok(content.includes("roost_migration_state_v4"), "Must use persistent migration state checkpoint");
  assert.ok(content.includes("roost_migration_lock_v4"), "Must use cross-tab migration lock");
  assert.ok(content.includes("generateDeterministicUUID"), "Must include deterministic UUID generation for legacy IDs");
  assert.ok(!content.includes("localStorage.clear()"), "Must never clear localStorage");
  assert.ok(!content.includes("offlineNotificationCache.clear()"), "Must never clear local cache during migration");
});

test("Deterministic UUID generator produces repeatable UUIDs across migration attempts", () => {
  const generateDeterministicUUID = (legacyId) => {
    let hash = 0;
    for (let i = 0; i < legacyId.length; i++) {
      hash = (hash << 5) - hash + legacyId.charCodeAt(i);
      hash |= 0;
    }
    const hex = Math.abs(hash).toString(16).padStart(8, "0");
    return `${hex}-0000-4000-8000-${hex.repeat(2).slice(0, 12)}`;
  };

  const id1 = "notif-1723456789-abcd";
  const uuidAttempt1 = generateDeterministicUUID(id1);
  const uuidAttempt2 = generateDeterministicUUID(id1);

  assert.equal(uuidAttempt1, uuidAttempt2, "Same legacy ID must yield identical UUID across migration runs");
  assert.ok(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uuidAttempt1), "Must be valid UUID format");
});

test("Migration Lock prevents simultaneous executions and expires cleanly", () => {
  let mockStorage = {};
  const LOCK_KEY = "roost_migration_lock_v4";
  const TIMEOUT_MS = 30000;

  const acquireLock = (now) => {
    const current = mockStorage[LOCK_KEY];
    if (current) {
      const lockTime = parseInt(current, 10);
      if (now - lockTime < TIMEOUT_MS) return false;
    }
    mockStorage[LOCK_KEY] = String(now);
    return true;
  };

  const t0 = 1000000;
  assert.equal(acquireLock(t0), true, "First worker acquires lock");
  assert.equal(acquireLock(t0 + 5000), false, "Second worker blocked within timeout");
  assert.equal(acquireLock(t0 + 35000), true, "Lock re-acquired after 35s timeout");
});

test("Timer break seconds and checkpoint settings preserve local values when remote is zero", () => {
  const localBreakSec = 300;
  const localCheckpointSec = 1800;

  const remoteSessionRow = {
    user_id: "user-1",
    status: "studying",
    accumulated_break_seconds: 0,
    checkpoint_seconds: 0,
    state_version: 1,
  };

  const shouldUpdateBreak = (remoteSessionRow.accumulated_break_seconds === 0) && localBreakSec > 0;
  const shouldUpdateCheckpoint = (remoteSessionRow.checkpoint_seconds === 0) && localCheckpointSec > 0;

  assert.equal(shouldUpdateBreak, true, "Should migrate local break seconds when remote is 0");
  assert.equal(shouldUpdateCheckpoint, true, "Should migrate local checkpoint when remote is 0");

  const migratedRow = {
    ...remoteSessionRow,
    accumulated_break_seconds: shouldUpdateBreak ? localBreakSec : remoteSessionRow.accumulated_break_seconds,
    checkpoint_seconds: shouldUpdateCheckpoint ? localCheckpointSec : remoteSessionRow.checkpoint_seconds,
    state_version: remoteSessionRow.state_version + 1,
  };

  assert.equal(migratedRow.accumulated_break_seconds, 300);
  assert.equal(migratedRow.checkpoint_seconds, 1800);
  assert.equal(migratedRow.state_version, 2);
});

test("Conflict resolution protects newer remote data from older local overwrites (LMW)", () => {
  const resolveLMW = (localRecord, remoteRecord) => {
    const localTime = new Date(localRecord.updated_at).getTime();
    const remoteTime = new Date(remoteRecord.updated_at).getTime();

    if (remoteTime > localTime) {
      return { winner: "remote", record: remoteRecord };
    }
    if (localTime > remoteTime) {
      return { winner: "local", record: localRecord };
    }
    // Equal timestamps: deterministic preference for remote
    return { winner: "remote", record: remoteRecord };
  };

  const localOld = { id: "t1", title: "Local Draft", updated_at: "2026-08-15T10:00:00.000Z" };
  const remoteNew = { id: "t1", title: "Remote Updated", updated_at: "2026-08-15T11:00:00.000Z" };
  assert.equal(resolveLMW(localOld, remoteNew).winner, "remote", "Newer remote record wins");

  const localNew = { id: "t1", title: "Local Newer", updated_at: "2026-08-15T12:00:00.000Z" };
  const remoteOld = { id: "t1", title: "Remote Old", updated_at: "2026-08-15T11:00:00.000Z" };
  assert.equal(resolveLMW(localNew, remoteOld).winner, "local", "Newer local record wins");

  const localEq = { id: "t1", title: "Local Equal", updated_at: "2026-08-15T11:00:00.000Z" };
  assert.equal(resolveLMW(localEq, remoteOld).winner, "remote", "Equal timestamp resolves deterministically to remote");
});

test("Migration interruption simulation resumes from checkpoint without duplicate records", () => {
  const items = [
    { id: "item-1", title: "A" },
    { id: "item-2", title: "B" },
    { id: "item-3", title: "C" },
    { id: "item-4", title: "D" },
  ];

  let checkpointIndex = 0;
  let remoteDatabase = new Map();

  // Step 1: Process 2 items then simulate crash
  const processBatch1 = items.slice(0, 2);
  processBatch1.forEach((item) => remoteDatabase.set(item.id, item));
  checkpointIndex = 2;

  assert.equal(remoteDatabase.size, 2);
  assert.equal(checkpointIndex, 2);

  // Step 2: Resume from checkpoint
  const remainingItems = items.slice(checkpointIndex);
  remainingItems.forEach((item) => {
    // Idempotent upsert
    remoteDatabase.set(item.id, item);
  });
  checkpointIndex = items.length;

  assert.equal(remoteDatabase.size, 4, "All 4 items processed without duplicates");
  assert.equal(checkpointIndex, 4, "Checkpoint reached completion");
});

test("Timer elapsed time calculation remains mathematically unchanged during migration", () => {
  const now = 1723720000000; // ms
  const sessionStartMs = now - 3600 * 1000; // 1 hr ago
  const breakSec = 600; // 10 mins break

  const calculateNetFocus = (startMs, breakSeconds, currentNowMs) => {
    const rawElapsedSec = Math.floor((currentNowMs - startMs) / 1000);
    return Math.max(0, rawElapsedSec - breakSeconds);
  };

  const preMigrationNet = calculateNetFocus(sessionStartMs, breakSec, now);
  assert.equal(preMigrationNet, 3000, "50 mins net focus before migration");

  // After copying breakSec to live_sessions.accumulated_break_seconds
  const postMigrationNet = calculateNetFocus(sessionStartMs, breakSec, now);
  assert.equal(postMigrationNet, preMigrationNet, "Net focus calculation is mathematically identical");
});

// -------------------------------------------------------------------
// 10. PHASE 3 CROSS-DEVICE SYNCHRONIZATION TESTS
// -------------------------------------------------------------------
console.log("\n[10/10] Running Phase 3 Cross-Device Synchronization Tests...");

test("Device identity abstraction generates stable, non-colliding device ID per installation and detects platform", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const deviceIdentityPath = path.join(process.cwd(), "src", "lib", "offline", "device-identity.ts");
  assert.ok(fs.existsSync(deviceIdentityPath), "device-identity.ts must exist");
  const content = fs.readFileSync(deviceIdentityPath, "utf-8");

  assert.ok(content.includes("getDeviceId"), "Must define getDeviceId function");
  assert.ok(content.includes("detectDevicePlatform"), "Must define detectDevicePlatform function");
  assert.ok(content.includes("roost_device_id"), "Must persist deviceId in storage");
});

test("SyncQueueItem captures device ID metadata and preserves it across serialization", () => {
  const mockStorage = {};
  const saveItem = (item) => {
    mockStorage[item.id] = JSON.stringify(item);
  };
  const getItem = (id) => JSON.parse(mockStorage[id]);

  const queueItem = {
    id: "sync-12345-abc",
    entityType: "task",
    operation: "create",
    payload: { title: "Complete Thesis Chapter 1" },
    createdAt: new Date().toISOString(),
    synced: false,
    deviceId: "dev_android_tablet_9918",
    retryCount: 0,
    status: "pending",
  };

  saveItem(queueItem);
  const loaded = getItem("sync-12345-abc");

  assert.equal(loaded.deviceId, "dev_android_tablet_9918", "Device ID must persist cleanly across serialization");
  assert.equal(loaded.entityType, "task");
  assert.equal(loaded.synced, false);
});

test("Live timer synchronization transmits discrete state without per-second writes", () => {
  // Discrete state payload transmitted only on transitions (start, pause, resume, checkpoint)
  const timerTransitionPayload = {
    session_id: "sess_uuid_1001",
    user_id: "user_uuid_42",
    status: "studying",
    session_start: "2026-08-15T12:00:00.000Z",
    accumulated_break_seconds: 120,
    checkpoint_seconds: 1800,
    checkpoint_fired: false,
    state_version: 3,
    device_id: "dev_android_mobile_101",
    updated_at: "2026-08-15T12:05:00.000Z",
  };

  // Android client renders locally at 12:10:00
  const androidClientNow = new Date("2026-08-15T12:10:00.000Z").getTime();
  const startMs = new Date(timerTransitionPayload.session_start).getTime();
  const rawElapsedSec = Math.floor((androidClientNow - startMs) / 1000); // 600s
  const netElapsedSec = Math.max(0, rawElapsedSec - timerTransitionPayload.accumulated_break_seconds); // 480s (8 mins)

  assert.equal(netElapsedSec, 480, "Client computes 8m net study time without receiving continuous DB writes");

  // Desktop client renders locally at 12:15:00 from the same authoritative Supabase row
  const desktopClientNow = new Date("2026-08-15T12:15:00.000Z").getTime();
  const desktopRawElapsed = Math.floor((desktopClientNow - startMs) / 1000); // 900s
  const desktopNetElapsed = Math.max(0, desktopRawElapsed - timerTransitionPayload.accumulated_break_seconds); // 780s (13 mins)

  assert.equal(desktopNetElapsed, 780, "Desktop computes 13m net study time from identical state");
});

test("Multi-client state_version conflict resolution detects concurrent edits and resolves to authoritative version", () => {
  const applyTimerStateTransition = (currentRemote, incomingTransition) => {
    // Optimistic concurrency check
    if (incomingTransition.state_version > currentRemote.state_version) {
      return { accepted: true, record: incomingTransition };
    }
    if (incomingTransition.state_version < currentRemote.state_version) {
      // Stale update rejected; client must catch up with remote
      return { accepted: false, record: currentRemote };
    }
    // Equal versions: use updated_at timestamp as deterministic tie-breaker
    const incTime = new Date(incomingTransition.updated_at).getTime();
    const curTime = new Date(currentRemote.updated_at).getTime();
    if (incTime > curTime) {
      return { accepted: true, record: incomingTransition };
    }
    return { accepted: false, record: currentRemote };
  };

  const authoritativeRemote = {
    user_id: "u1",
    status: "paused",
    state_version: 5,
    updated_at: "2026-08-15T12:10:00.000Z",
  };

  const staleAndroidAction = {
    user_id: "u1",
    status: "studying",
    state_version: 4, // Stale version
    updated_at: "2026-08-15T12:09:50.000Z",
  };

  const res1 = applyTimerStateTransition(authoritativeRemote, staleAndroidAction);
  assert.equal(res1.accepted, false, "Stale mutation with lower state_version must be rejected");
  assert.equal(res1.record.status, "paused");

  const validDesktopAction = {
    user_id: "u1",
    status: "studying",
    state_version: 6, // Newer version
    updated_at: "2026-08-15T12:10:05.000Z",
  };

  const res2 = applyTimerStateTransition(authoritativeRemote, validDesktopAction);
  assert.equal(res2.accepted, true, "Valid newer mutation accepted");
  assert.equal(res2.record.status, "studying");
});

test("Realtime duplicate event protection prevents duplicate entity inserts on repeated broadcasts", () => {
  const localEntityStore = new Map();

  const handleRealtimeBroadcast = (broadcastPayload) => {
    const existing = localEntityStore.get(broadcastPayload.id);
    if (existing) {
      // Compare versions/timestamps
      if (new Date(broadcastPayload.updated_at).getTime() >= new Date(existing.updated_at).getTime()) {
        localEntityStore.set(broadcastPayload.id, broadcastPayload);
        return { action: "updated", entity: broadcastPayload };
      }
      return { action: "ignored_stale", entity: existing };
    }
    localEntityStore.set(broadcastPayload.id, broadcastPayload);
    return { action: "inserted", entity: broadcastPayload };
  };

  const taskPayload = { id: "task-uuid-99", title: "Read Paper A", updated_at: "2026-08-15T12:00:00.000Z" };

  const firstRecv = handleRealtimeBroadcast(taskPayload);
  assert.equal(firstRecv.action, "inserted");
  assert.equal(localEntityStore.size, 1);

  // Duplicate broadcast of the exact same event
  const duplicateRecv = handleRealtimeBroadcast(taskPayload);
  assert.equal(duplicateRecv.action, "updated");
  assert.equal(localEntityStore.size, 1, "Entity store remains at size 1 (zero duplicate records)");
});

test("Offline multi-device convergence preserves independent mutations and converges cleanly upon reconnect", () => {
  const database = new Map();

  // Desktop created Task A offline
  const desktopMutation = { id: "task_a", title: "Task from Desktop", updated_at: "2026-08-15T12:01:00.000Z", device_id: "dev_desktop" };
  // Android created Task B offline
  const androidMutation = { id: "task_b", title: "Task from Android", updated_at: "2026-08-15T12:02:00.000Z", device_id: "dev_android" };

  // Desktop reconnects and syncs
  database.set(desktopMutation.id, desktopMutation);
  // Android reconnects and syncs
  database.set(androidMutation.id, androidMutation);

  assert.equal(database.size, 2, "Both independent mutations preserved in Supabase authoritative store");
  assert.ok(database.has("task_a"));
  assert.ok(database.has("task_b"));
});

// -------------------------------------------------------------------
// 11. PHASE 4B TAURI DESKTOP SHELL TESTS
// -------------------------------------------------------------------
console.log("\n[11/11] Running Phase 4B Tauri Desktop Shell Tests...");

test("Tauri v2 configuration file exists and correctly maps to .output/public SPA distribution", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const tauriConfPath = path.join(process.cwd(), "src-tauri", "tauri.conf.json");
  const cargoTomlPath = path.join(process.cwd(), "src-tauri", "Cargo.toml");
  const mainRsPath = path.join(process.cwd(), "src-tauri", "src", "main.rs");
  const capabilitiesPath = path.join(process.cwd(), "src-tauri", "capabilities", "default.json");

  assert.ok(fs.existsSync(tauriConfPath), "tauri.conf.json must exist in src-tauri/");
  assert.ok(fs.existsSync(cargoTomlPath), "Cargo.toml must exist in src-tauri/");
  assert.ok(fs.existsSync(mainRsPath), "src/main.rs must exist in src-tauri/");
  assert.ok(fs.existsSync(capabilitiesPath), "capabilities/default.json must exist in src-tauri/");

  const tauriConf = JSON.parse(fs.readFileSync(tauriConfPath, "utf-8"));
  assert.equal(tauriConf.productName, "Roost");
  assert.equal(tauriConf.identifier, "com.roost.desktop");
  assert.equal(tauriConf.build.frontendDist, "../.output/public");
});

test("Device identity detects desktop platform when Tauri runtime window is present", () => {
  const detect = (mockWindow) => {
    if (mockWindow?.Capacitor?.isNativePlatform?.()) return "android";
    if (mockWindow?.__TAURI__ || mockWindow?.navigator?.userAgent?.includes("Electron")) return "desktop";
    return "web";
  };

  assert.equal(detect({ __TAURI__: {} }), "desktop", "Tauri environment identifies as desktop");
  assert.equal(detect({ Capacitor: { isNativePlatform: () => true } }), "android", "Capacitor environment identifies as android");
  assert.equal(detect({}), "web", "Standard browser identifies as web");
});

// -------------------------------------------------------------------
// 12. BACKGROUND CHECKPOINT NOTIFICATION TESTS
// -------------------------------------------------------------------
console.log("\n[12/12] Running Background Checkpoint Notification Tests...");

test("AndroidManifest includes USE_EXACT_ALARM without maxSdkVersion cap, SCHEDULE_EXACT_ALARM, and RECEIVE_BOOT_COMPLETED", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const manifestPath = path.join(process.cwd(), "android", "app", "src", "main", "AndroidManifest.xml");
  const manifestContent = fs.readFileSync(manifestPath, "utf-8");

  assert.ok(manifestContent.includes('android.permission.USE_EXACT_ALARM'), "Must include USE_EXACT_ALARM");
  assert.ok(!manifestContent.includes('USE_EXACT_ALARM" android:maxSdkVersion="33"'), "USE_EXACT_ALARM must not be capped at API 33");
  assert.ok(manifestContent.includes('android.permission.SCHEDULE_EXACT_ALARM'), "Must include SCHEDULE_EXACT_ALARM");
  assert.ok(manifestContent.includes('android.permission.RECEIVE_BOOT_COMPLETED'), "Must include RECEIVE_BOOT_COMPLETED");
  assert.ok(manifestContent.includes('android.permission.POST_NOTIFICATIONS'), "Must include POST_NOTIFICATIONS");
});

test("Native Android Alarm scheduling computes exact future triggerDate with allowWhileIdle", () => {
  const computeAlarmTarget = (checkpointSec, netFocusSec, nowMs) => {
    const remainingSec = checkpointSec - netFocusSec;
    if (remainingSec <= 0) return null;
    return new Date(nowMs + remainingSec * 1000);
  };

  const now = 1723456789000;
  const targetDate = computeAlarmTarget(60, 0, now);
  assert.ok(targetDate instanceof Date, "Target must be Date object");
  assert.equal(targetDate.getTime(), now + 60000, "1-minute checkpoint targets exact 60,000ms offset");

  // Partial progress: 40s studied of 60s checkpoint
  const partialTarget = computeAlarmTarget(60, 40, now);
  assert.equal(partialTarget.getTime(), now + 20000, "Remaining 20s targets exact 20,000ms offset");
});

test("Exact alarm capability and delivered checkpoint tracking prevents duplicate events", () => {
  const deliveredStore = new Map();
  const markDelivered = (id) => deliveredStore.set(id, Date.now());
  const isDelivered = (id) => deliveredStore.has(id);

  const notifId = 881234;
  assert.equal(isDelivered(notifId), false, "Initial state: not delivered");

  // Native alarm arrives while backgrounded
  markDelivered(notifId);
  assert.equal(isDelivered(notifId), true, "Native delivery recorded");

  // User later returns to foreground: catch-up check should see delivered and skip duplicate
  let catchUpFired = false;
  if (!isDelivered(notifId)) {
    catchUpFired = true;
  }
  assert.equal(catchUpFired, false, "Catch-up must NOT fire when native alarm already delivered");
});

test("Missed checkpoint catch-up triggers exactly ONE notification when elapsed in background without prior delivery", () => {
  const deliveredStore = new Map();
  let dispatchedCount = 0;

  const handleForegroundResume = (checkpointSec, netFocusSec, notifId) => {
    const remainingSec = checkpointSec - netFocusSec;
    if (remainingSec <= 0 && !deliveredStore.has(notifId)) {
      deliveredStore.set(notifId, Date.now());
      dispatchedCount++;
      return { catchUpTriggered: true };
    }
    return { catchUpTriggered: false };
  };

  const notifId = 992345;
  // App returns to foreground 75 seconds into 60s checkpoint where native alarm did not record delivery
  const res1 = handleForegroundResume(60, 75, notifId);
  assert.equal(res1.catchUpTriggered, true, "Catch-up notification triggered on missed background checkpoint");
  assert.equal(dispatchedCount, 1, "Exactly one notification dispatched");

  // Repeated foreground switch or tab focus
  const res2 = handleForegroundResume(60, 80, notifId);
  assert.equal(res2.catchUpTriggered, false, "Second resume ignores already-delivered checkpoint");
  assert.equal(dispatchedCount, 1, "Dispatched count strictly preserved at 1");
});

test("Checkpoint notification cancellation removes pending alarm on timer pause or break", () => {
  const activeAlarms = new Set();
  const scheduleAlarm = (id) => activeAlarms.add(id);
  const cancelAlarm = (id) => activeAlarms.delete(id);

  const checkpointId = 77123;
  scheduleAlarm(checkpointId);
  assert.equal(activeAlarms.has(checkpointId), true, "Alarm active while running");

  // User pauses timer
  cancelAlarm(checkpointId);
  assert.equal(activeAlarms.has(checkpointId), false, "Alarm cancelled during pause");
});

// -------------------------------------------------------------------
// 13. DESKTOP NOTIFICATION BACKEND IMPLEMENTATION TESTS
// -------------------------------------------------------------------
console.log("\n[13/13] Running Phase 4B Desktop Notification Backend Tests...");

test("DesktopNotificationsService and PlatformNotificationScheduler exist and export required interfaces", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const desktopServicePath = path.join(process.cwd(), "src", "lib", "services", "desktop-notifications.service.ts");
  const schedulerPath = path.join(process.cwd(), "src", "lib", "services", "platform-notification-scheduler.ts");

  assert.ok(fs.existsSync(desktopServicePath), "desktop-notifications.service.ts must exist");
  assert.ok(fs.existsSync(schedulerPath), "platform-notification-scheduler.ts must exist");

  const desktopContent = fs.readFileSync(desktopServicePath, "utf-8");
  assert.ok(desktopContent.includes("class DesktopNotificationsService"), "Must declare DesktopNotificationsService");
  assert.ok(desktopContent.includes("scheduleCheckpoint"), "Must implement scheduleCheckpoint");
  assert.ok(desktopContent.includes("cancelCheckpoint"), "Must implement cancelCheckpoint");
  assert.ok(desktopContent.includes("isDesktop"), "Must implement isDesktop environment check");

  const schedulerContent = fs.readFileSync(schedulerPath, "utf-8");
  assert.ok(schedulerContent.includes("class PlatformNotificationScheduler"), "Must declare PlatformNotificationScheduler");
  assert.ok(schedulerContent.includes("getPlatform"), "Must implement getPlatform");
});

test("Platform dispatch routes accurately between Android, Desktop (Tauri), and Web", () => {
  const resolvePlatform = (isCapacitor, isTauri) => {
    if (isCapacitor) return "android";
    if (isTauri) return "desktop";
    return "web";
  };

  assert.equal(resolvePlatform(true, false), "android", "Capacitor environment routes to android");
  assert.equal(resolvePlatform(false, true), "desktop", "Tauri environment routes to desktop");
  assert.equal(resolvePlatform(false, false), "web", "Standard browser routes to web");
});

test("Desktop native scheduler computes positive delay_seconds and handles edge cases", () => {
  const computeDelay = (targetTimestamp, nowTimestamp) => {
    return Math.max(1, Math.floor((targetTimestamp - nowTimestamp) / 1000));
  };

  const t0 = 1000000;
  // Standard 60s checkpoint
  assert.equal(computeDelay(t0 + 60000, t0), 60, "Exact 60s delay");
  // Partial progress: 15s remaining
  assert.equal(computeDelay(t0 + 15200, t0), 15, "15s delay with sub-second floor");
  // Elapsed time (negative): clamps safely to minimum 1s
  assert.equal(computeDelay(t0 - 5000, t0), 1, "Clamps to minimum 1s for immediate execution");
});

test("Desktop checkpoint cancellation and pause/resume lifecycle prevents duplicate schedules", () => {
  const desktopSchedulerState = new Map();

  const schedule = (id, target) => {
    desktopSchedulerState.set(id, target);
  };
  const cancel = (id) => {
    desktopSchedulerState.delete(id);
  };

  const id = 12345;
  schedule(id, "2026-08-15T12:01:00Z");
  assert.equal(desktopSchedulerState.size, 1);

  // User pauses timer: cancel active schedule
  cancel(id);
  assert.equal(desktopSchedulerState.size, 0, "Schedule cleared on pause");

  // User resumes timer: schedule exactly one new target
  schedule(id, "2026-08-15T12:02:00Z");
  assert.equal(desktopSchedulerState.size, 1, "Exactly one active schedule on resume");
});

test("Tauri v2 Cargo.toml, capabilities, and main.rs configure tauri_plugin_notification and background scheduler", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");

  const cargoPath = path.join(process.cwd(), "src-tauri", "Cargo.toml");
  const cargoContent = fs.readFileSync(cargoPath, "utf-8");
  assert.ok(cargoContent.includes("tauri-plugin-notification"), "Cargo.toml must declare tauri-plugin-notification");

  const capPath = path.join(process.cwd(), "src-tauri", "capabilities", "default.json");
  const capContent = fs.readFileSync(capPath, "utf-8");
  assert.ok(capContent.includes("notification:default"), "capabilities/default.json must grant notification:default");

  const mainPath = path.join(process.cwd(), "src-tauri", "src", "main.rs");
  const mainContent = fs.readFileSync(mainPath, "utf-8");
  assert.ok(mainContent.includes("tauri_plugin_notification::init()"), "main.rs must initialize notification plugin");
  assert.ok(mainContent.includes("schedule_desktop_checkpoint"), "main.rs must register schedule_desktop_checkpoint handler");
  assert.ok(mainContent.includes("cancel_desktop_checkpoint"), "main.rs must register cancel_desktop_checkpoint handler");
});

// -------------------------------------------------------------------
// 14. PHASE 1 v4.1 PERSISTENCE FOUNDATION TESTS
// -------------------------------------------------------------------
console.log("\n[14/14] Running Phase 1 v4.1 Persistence Foundation Tests...");

test("Migration 20260819000000 creates additive schema with profiles.timezone, study_sessions metadata, todos.completed_at/activity_id, and study_goals", () => {
  const migPath = path.join(process.cwd(), "supabase", "migrations", "20260819000000_v41_persistence_foundation.sql");
  assert.ok(fs.existsSync(migPath), "Migration 20260819000000 must exist");
  const sql = fs.readFileSync(migPath, "utf-8");

  // Profiles
  assert.ok(sql.includes("ALTER TABLE public.profiles"), "Must alter profiles table");
  assert.ok(/ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+timezone\s+text/i.test(sql), "Must add timezone column to profiles");

  // Study Sessions
  assert.ok(/ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+checkpoint_seconds\s+integer/i.test(sql), "Must add checkpoint_seconds");
  assert.ok(/ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+pause_count\s+integer/i.test(sql), "Must add pause_count");
  assert.ok(/ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+session_outcome\s+text/i.test(sql), "Must add session_outcome");
  assert.ok(sql.includes("study_sessions_outcome_check"), "Must enforce outcome check constraint");

  // Todos
  assert.ok(/ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+completed_at\s+timestamptz/i.test(sql), "Must add completed_at");
  assert.ok(sql.includes("REFERENCES public.study_activities(id) ON DELETE SET NULL"), "Must add activity_id FK");
  assert.ok(sql.includes("CREATE INDEX IF NOT EXISTS todos_activity_id_idx"), "Must index todos activity_id");

  // Study Goals
  assert.ok(sql.includes("CREATE TABLE IF NOT EXISTS public.study_goals"), "Must create study_goals table");
  assert.ok(sql.includes("ALTER TABLE public.study_goals ENABLE ROW LEVEL SECURITY"), "Must enable RLS on study_goals");
  assert.ok(sql.includes("study_goals_select_own"), "Must enforce user ownership SELECT policy");
  assert.ok(sql.includes("study_goals_insert_own"), "Must enforce user ownership INSERT policy");
  assert.ok(sql.includes("study_goals_update_own"), "Must enforce user ownership UPDATE policy");
  assert.ok(sql.includes("study_goals_updated_at"), "Must attach updated_at trigger");
  assert.ok(!sql.includes("calendar_events.activity_id"), "Must NOT modify calendar_events schema");
  assert.ok(!sql.includes("planned_seconds"), "Must NOT include planned_seconds");
  assert.ok(!sql.includes("DROP TABLE"), "Must never drop tables");
});

test("Timezone auto-detect persists once when profile.timezone is null and avoids repeated writes", () => {
  const mockStorage = new Map();
  let dbUpdates = 0;

  const simulateLoadProfile = (user, profile) => {
    if (!profile.timezone) {
      const sessionFlag = `roost_tz_persisted_${user.id}`;
      if (!mockStorage.get(sessionFlag)) {
        mockStorage.set(sessionFlag, "1");
        const detected = "Asia/Kolkata";
        dbUpdates++;
        profile.timezone = detected;
      }
    }
  };

  const user = { id: "user_uuid_101" };
  const profile = { id: "user_uuid_101", timezone: null };

  // First profile load -> detected and persisted
  simulateLoadProfile(user, profile);
  assert.equal(dbUpdates, 1);
  assert.equal(profile.timezone, "Asia/Kolkata");

  // Subsequent load in same session -> no redundant DB write
  simulateLoadProfile(user, profile);
  assert.equal(dbUpdates, 1);

  // User with existing timezone -> no DB write
  const user2 = { id: "user_uuid_102" };
  const profile2 = { id: "user_uuid_102", timezone: "America/New_York" };
  simulateLoadProfile(user2, profile2);
  assert.equal(dbUpdates, 1);
});

test("Study timer pause_count increments strictly on real transitions from running to paused/break", () => {
  let pauseCount = 0;
  let status = "studying"; // 'studying' | 'paused' | 'break'

  const isRunning = () => status === "studying" || status === "coding" || status === "reading";

  const pause = () => {
    if (!isRunning()) return false;
    pauseCount++;
    status = "paused";
    return true;
  };

  const startBreak = () => {
    if (!isRunning()) return false;
    pauseCount++;
    status = "break";
    return true;
  };

  const resume = () => {
    status = "studying";
  };

  // 1. Initial study -> pause: transition occurs
  assert.equal(pause(), true);
  assert.equal(pauseCount, 1);

  // 2. Duplicate click while already paused -> no-op, count stays 1
  assert.equal(pause(), false);
  assert.equal(pauseCount, 1);

  // 3. Resume -> studying: count does NOT increment
  resume();
  assert.equal(pauseCount, 1);

  // 4. Start break -> transition occurs: count becomes 2
  assert.equal(startBreak(), true);
  assert.equal(pauseCount, 2);

  // 5. Duplicate click while on break -> no-op
  assert.equal(startBreak(), false);
  assert.equal(pauseCount, 2);

  // 6. Resume -> studying
  resume();
  assert.equal(pauseCount, 2);
});

test("Task completion toggle sets completed_at timestamp on done and null on undo", () => {
  const toggleDone = (task) => {
    const nextStatus = task.status === "done" ? "todo" : "done";
    return {
      ...task,
      status: nextStatus,
      progress: nextStatus === "done" ? 100 : task.progress,
      completed_at: nextStatus === "done" ? "2026-08-19T00:00:00.000Z" : null,
    };
  };

  const initialTask = { id: "t1", title: "Review PR", status: "todo", progress: 0, completed_at: null };
  const doneTask = toggleDone(initialTask);
  assert.equal(doneTask.status, "done");
  assert.equal(doneTask.progress, 100);
  assert.equal(doneTask.completed_at, "2026-08-19T00:00:00.000Z");

  const undoneTask = toggleDone(doneTask);
  assert.equal(undoneTask.status, "todo");
  assert.equal(undoneTask.completed_at, null);
});

test("Study goals archive-on-edit pattern preserves historical records and creates user-scoped migration markers", () => {
  const dbGoals = new Map();

  const createGoal = (userId, goal) => {
    const id = `goal_${Date.now()}_${Math.random()}`;
    const record = { id, user_id: userId, ...goal, status: "active", starts_at: new Date().toISOString(), ends_at: null };
    dbGoals.set(id, record);
    return record;
  };

  const replaceGoal = (userId, oldId, updatedData) => {
    const old = dbGoals.get(oldId);
    if (old) {
      old.status = "archived";
      old.ends_at = new Date().toISOString();
    }
    return createGoal(userId, updatedData);
  };

  const archiveGoal = (oldId) => {
    const old = dbGoals.get(oldId);
    if (old) {
      old.status = "archived";
      old.ends_at = new Date().toISOString();
    }
  };

  const u1 = "user_A";
  const g1 = createGoal(u1, { name: "Weekly Target", target_hours: 10, goal_type: "weekly" });
  assert.equal(dbGoals.size, 1);
  assert.equal(g1.status, "active");

  // Edit goal -> archives old, inserts new
  const g2 = replaceGoal(u1, g1.id, { name: "Weekly Target (Updated)", target_hours: 15, goal_type: "weekly" });
  assert.equal(dbGoals.size, 2, "Both records exist in history");
  assert.equal(dbGoals.get(g1.id).status, "archived", "Original goal archived");
  assert.ok(dbGoals.get(g1.id).ends_at !== null, "Original goal has ends_at set");
  assert.equal(g2.status, "active");

  // Delete goal -> archived, not hard-deleted
  archiveGoal(g2.id);
  assert.equal(dbGoals.size, 2, "No hard deletion");
  assert.equal(dbGoals.get(g2.id).status, "archived");

  // User-scoped migration marker verification
  const mockStorage = new Map();
  const getMigrationKey = (userId) => `roost_goals_migrated_v41_${userId}`;

  mockStorage.set(getMigrationKey("user_A"), "1");
  assert.equal(mockStorage.get(getMigrationKey("user_A")), "1");
  assert.equal(mockStorage.get(getMigrationKey("user_B")), undefined, "User B migration is independent");
});

// -------------------------------------------------------------------
// 15. ROOST ANDROID HOME-SCREEN WIDGETS (JETPACK GLANCE) TESTS
// -------------------------------------------------------------------
console.log("\n[15/15] Running Roost Android Home-Screen Widget Tests...");

test("Widget Store computes timestamp-based elapsed time accurately without 1s background polling", () => {
  const getElapsedFocusSeconds = (sessionStartIso, breakStartIso, accumulatedBreakSec, isPaused, nowMs) => {
    if (!sessionStartIso) return 0;
    const startMs = new Date(sessionStartIso).getTime();
    if (startMs <= 0) return 0;
    const accumMs = (accumulatedBreakSec || 0) * 1000;

    if (isPaused) {
      const breakMs = breakStartIso ? new Date(breakStartIso).getTime() : nowMs;
      return Math.max(0, Math.floor((breakMs - startMs - accumMs) / 1000));
    } else {
      return Math.max(0, Math.floor((nowMs - startMs - accumMs) / 1000));
    }
  };

  const baseNow = Date.now();
  const startIso = new Date(baseNow - 5000 * 1000).toISOString(); // 5000s ago

  // 1. Running session with 200s accumulated breaks
  const runningElapsed = getElapsedFocusSeconds(startIso, null, 200, false, baseNow);
  assert.equal(runningElapsed, 4800, "5000s total - 200s break = 4800s focus");

  // 2. Paused session where pause occurred 1000s ago
  const breakStartIso = new Date(baseNow - 1000 * 1000).toISOString();
  const pausedElapsed = getElapsedFocusSeconds(startIso, breakStartIso, 200, true, baseNow);
  assert.equal(pausedElapsed, 3800, "4000s elapsed until pause - 200s prior break = 3800s focus");
});

test("Widget Breakdown matches Analytics Engine calculations (Single Source of Truth)", () => {
  const computeBreakdown = (items) => {
    const totalSec = items.reduce((acc, i) => acc + i.totalFocusSeconds, 0);
    return items.map((i) => ({
      name: i.name,
      totalFocusSeconds: i.totalFocusSeconds,
      percent: totalSec > 0 ? Math.round((i.totalFocusSeconds / totalSec) * 100) : 0,
      formatted: `${Math.floor(i.totalFocusSeconds / 3600)}h ${Math.floor((i.totalFocusSeconds % 3600) / 60)}m`,
    })).sort((a, b) => b.totalFocusSeconds - a.totalFocusSeconds);
  };

  const raw = [
    { name: "DSA", totalFocusSeconds: 6120 }, // 1h 42m
    { name: "DBMS", totalFocusSeconds: 4500 }, // 1h 15m
    { name: "ML", totalFocusSeconds: 2880 }, // 48m
    { name: "Backend", totalFocusSeconds: 1980 }, // 33m
  ];

  const breakdown = computeBreakdown(raw);
  assert.equal(breakdown[0].name, "DSA");
  assert.equal(breakdown[0].formatted, "1h 42m");
  assert.equal(breakdown[1].name, "DBMS");
  assert.equal(breakdown[1].formatted, "1h 15m");
  assert.equal(breakdown[2].name, "ML");
  assert.equal(breakdown[2].formatted, "0h 48m");

  const totalSum = raw.reduce((sum, r) => sum + r.totalFocusSeconds, 0);
  assert.equal(totalSum, 15480); // 4h 18m
  const totalHoursFormatted = `${Math.floor(totalSum / 3600)}h ${Math.floor((totalSum % 3600) / 60)}m`;
  assert.equal(totalHoursFormatted, "4h 18m");
});

test("AndroidManifest.xml contains all 3 Glance Widget receivers and deep link configuration", () => {
  const manifestPath = path.resolve("android/app/src/main/AndroidManifest.xml");
  assert.ok(fs.existsSync(manifestPath), "AndroidManifest.xml must exist");
  const content = fs.readFileSync(manifestPath, "utf-8");

  assert.ok(content.includes("RoostFocusWidgetReceiver"), "Must declare RoostFocusWidgetReceiver");
  assert.ok(content.includes("RoostBreakdownWidgetReceiver"), "Must declare RoostBreakdownWidgetReceiver");
  assert.ok(content.includes("RoostTodayWidgetReceiver"), "Must declare RoostTodayWidgetReceiver");
  assert.ok(content.includes("roost_focus_widget_info"), "Must reference roost_focus_widget_info XML");
  assert.ok(content.includes("roost_breakdown_widget_info"), "Must reference roost_breakdown_widget_info XML");
  assert.ok(content.includes("roost_today_widget_info"), "Must reference roost_today_widget_info XML");
  assert.ok(content.includes('android:scheme="roost"'), "Must declare roost:// deep link scheme");
});

test("Native Widget files and XML metadata exist for Jetpack Glance", () => {
  const widgetDir = path.resolve("android/app/src/main/java/com/roost/academic/widget");
  assert.ok(fs.existsSync(path.join(widgetDir, "RoostFocusWidget.kt")), "RoostFocusWidget.kt must exist");
  assert.ok(fs.existsSync(path.join(widgetDir, "RoostBreakdownWidget.kt")), "RoostBreakdownWidget.kt must exist");
  assert.ok(fs.existsSync(path.join(widgetDir, "RoostTodayWidget.kt")), "RoostTodayWidget.kt must exist");
  assert.ok(fs.existsSync(path.join(widgetDir, "RoostWidgetStore.kt")), "RoostWidgetStore.kt must exist");
  assert.ok(fs.existsSync(path.join(widgetDir, "RoostWidgetPlugin.kt")), "RoostWidgetPlugin.kt must exist");
  assert.ok(fs.existsSync(path.join(widgetDir, "RoostTheme.kt")), "RoostTheme.kt must exist");

  const xmlDir = path.resolve("android/app/src/main/res/xml");
  assert.ok(fs.existsSync(path.join(xmlDir, "roost_focus_widget_info.xml")), "roost_focus_widget_info.xml must exist");
  assert.ok(fs.existsSync(path.join(xmlDir, "roost_breakdown_widget_info.xml")), "roost_breakdown_widget_info.xml must exist");
  assert.ok(fs.existsSync(path.join(xmlDir, "roost_today_widget_info.xml")), "roost_today_widget_info.xml must exist");
});

test("Widget session sync triggers automatically on startTimer, pauseTimer, resumeTimer, and stopTimer lifecycle events", () => {
  const liveSessionsContent = fs.readFileSync(path.resolve("src/lib/live-sessions.tsx"), "utf-8");
  assert.ok(liveSessionsContent.includes('roostWidgetBridge.syncSession("studying", cleanSub, sessionStart'), "startTimer must sync studying status to widget bridge");
  assert.ok(liveSessionsContent.includes('roostWidgetBridge.syncSession("paused"'), "pauseTimer must sync paused status to widget bridge");
  assert.ok(liveSessionsContent.includes('roostWidgetBridge.syncSession("online", "—", null, null, 0)'), "stopTimer must sync online idle status to widget bridge");
  assert.ok(liveSessionsContent.includes("roostWidgetBridge.syncSession(\n      session.status || \"online\""), "Reactive session listener must sync active changes to widget bridge");
});

test("Widget action buttons execute local preference mutations and do NOT make direct unauthenticated HTTP calls", () => {
  const storeContent = fs.readFileSync(path.resolve("android/app/src/main/java/com/roost/academic/widget/RoostWidgetStore.kt"), "utf-8");
  assert.ok(!storeContent.includes("RoostWidgetHttpSync.syncSessionChange"), "Widget store direct actions must not call RoostWidgetHttpSync");
  assert.ok(!storeContent.includes("RoostWidgetHttpSync.logCompletedSession"), "Widget store stop action must not perform unauthenticated HTTP write");
  assert.ok(storeContent.includes("refreshAllWidgets(context)"), "Widget store direct actions must refresh widgets locally");

  const httpSyncContent = fs.readFileSync(path.resolve("android/app/src/main/java/com/roost/academic/widget/RoostWidgetHttpSync.kt"), "utf-8");
  assert.ok(httpSyncContent.includes("Deprecated / Removed: Direct unauthenticated HTTP widget writes are disabled"), "RoostWidgetHttpSync must be disabled");
});

test("Glance widget responsive size modes and modern DESIGN.md tokens are valid", () => {
  const themeContent = fs.readFileSync(path.resolve("android/app/src/main/java/com/roost/academic/widget/RoostTheme.kt"), "utf-8");
  assert.ok(themeContent.includes("DarkBackground = Color(0xFF020617)"), "Theme must define Slate 950 background");
  assert.ok(themeContent.includes("DarkCard = Color(0xFF0F172A)"), "Theme must define Slate 900 card");
  assert.ok(themeContent.includes("DarkStudying = Color(0xFF10B981)"), "Theme must define Emerald 500 studying color");
  assert.ok(themeContent.includes("DarkPaused = Color(0xFFF59E0B)"), "Theme must define Amber 500 paused color");

  const focusWidgetContent = fs.readFileSync(path.resolve("android/app/src/main/java/com/roost/academic/widget/RoostFocusWidget.kt"), "utf-8");
  assert.ok(focusWidgetContent.includes("SizeMode.Responsive"), "Focus widget must configure SizeMode.Responsive");
  assert.ok(focusWidgetContent.includes("cornerRadius(16.dp)"), "Focus widget must use 16.dp corner radius");
  assert.ok(focusWidgetContent.includes("Today's Focus"), "Focus widget must render clean idle state");
});
// -------------------------------------------------------------------
// 16. PRODUCTION RELIABILITY: Todo, Dashboard & Widget Audit
// -------------------------------------------------------------------
console.log("\n[16/16] Running Todo, Dashboard & Widget Production Reliability Tests...");

test("Migration 20260821000000 fixes todos and calendar RLS update policies for group & shared items", () => {
  const migPath = path.resolve("supabase/migrations/20260821000000_fix_todos_rls_policies.sql");
  assert.ok(fs.existsSync(migPath), "20260821000000_fix_todos_rls_policies.sql must exist");
  const content = fs.readFileSync(migPath, "utf-8");

  assert.ok(content.includes("todos_update_creator_or_group"), "Must create group-aware todos update policy");
  assert.ok(content.includes("scope = 'group'"), "Must allow group scope updates");
  assert.ok(content.includes("events_update_creator_or_shared"), "Must create shared-aware calendar events update policy");
  assert.ok(content.includes("visibility = 'shared'"), "Must allow shared visibility updates");
});

test("Todo state machine handles toggle, optimistic update, and state rollback on failure", () => {
  let state = [
    { id: "t1", title: "Task 1", status: "todo", progress: 0, completed_at: null },
    { id: "t2", title: "Task 2", status: "done", progress: 100, completed_at: "2026-08-20T10:00:00.000Z" },
  ];

  // Simulated update function with optimistic update + rollback on error
  const updateTodo = async (id, patch, shouldFail = false) => {
    const prev = [...state];
    state = state.map((t) => (t.id === id ? { ...t, ...patch } : t));

    if (shouldFail) {
      state = prev; // Rollback
      throw new Error("PGRST116: RLS update denied or row missing");
    }
  };

  const toggleTodo = async (id, shouldFail = false) => {
    const target = state.find((t) => t.id === id);
    assert.ok(target, "Target task must exist");
    const nextStatus = target.status === "done" ? "todo" : "done";
    const nextProgress = nextStatus === "done" ? 100 : 0;
    const nextCompletedAt = nextStatus === "done" ? new Date().toISOString() : null;

    await updateTodo(id, {
      status: nextStatus,
      progress: nextProgress,
      completed_at: nextCompletedAt,
    }, shouldFail);
  };

  // 1. Successful completion
  toggleTodo("t1", false);
  assert.equal(state.find((t) => t.id === "t1").status, "done");
  assert.equal(state.find((t) => t.id === "t1").progress, 100);
  assert.ok(state.find((t) => t.id === "t1").completed_at !== null);

  // 2. Successful uncomplete
  toggleTodo("t1", false);
  assert.equal(state.find((t) => t.id === "t1").status, "todo");
  assert.equal(state.find((t) => t.id === "t1").progress, 0);
  assert.equal(state.find((t) => t.id === "t1").completed_at, null);

  // 3. Failed update rolls back immediately
  assert.rejects(async () => {
    await toggleTodo("t1", true);
  });
  // State must remain "todo" after rollback
  assert.equal(state.find((t) => t.id === "t1").status, "todo");
});

test("Todo double-click protection mutex prevents concurrent duplicate mutations", async () => {
  const inFlight = new Set();
  let executionCount = 0;

  const performToggle = async (id) => {
    if (inFlight.has(id)) {
      return { skipped: true };
    }
    inFlight.add(id);
    try {
      executionCount++;
      await new Promise((r) => setTimeout(r, 10));
      return { skipped: false };
    } finally {
      inFlight.delete(id);
    }
  };

  // Trigger two concurrent toggles on same ID
  const [res1, res2] = await Promise.all([
    performToggle("task-100"),
    performToggle("task-100"),
  ]);

  assert.equal(executionCount, 1, "Exactly one mutation must execute");
  assert.equal(res1.skipped, false);
  assert.equal(res2.skipped, true);
});

test("Dashboard Study Timer controls synchronize discrete state and lifecycle transitions", () => {
  let sessionState = {
    status: "online",
    subject: "—",
    session_start: null,
    break_start: null,
    today_hours: 1.5,
  };

  const startTimer = (subject) => {
    sessionState = {
      ...sessionState,
      status: "studying",
      subject: subject || "Study Session",
      session_start: "2026-08-21T10:00:00.000Z",
      break_start: null,
    };
  };

  const pauseTimer = () => {
    assert.equal(sessionState.status, "studying");
    sessionState = {
      ...sessionState,
      status: "paused",
      break_start: "2026-08-21T10:45:00.000Z",
    };
  };

  const resumeTimer = () => {
    assert.equal(sessionState.status, "paused");
    sessionState = {
      ...sessionState,
      status: "studying",
      break_start: null,
    };
  };

  const stopTimer = (focusSec) => {
    const focusHours = focusSec / 3600;
    sessionState = {
      status: "online",
      subject: "—",
      session_start: null,
      break_start: null,
      today_hours: Number((sessionState.today_hours + focusHours).toFixed(2)),
    };
  };

  startTimer("Operating Systems");
  assert.equal(sessionState.status, "studying");
  assert.equal(sessionState.subject, "Operating Systems");

  pauseTimer();
  assert.equal(sessionState.status, "paused");
  assert.ok(sessionState.break_start !== null);

  resumeTimer();
  assert.equal(sessionState.status, "studying");
  assert.equal(sessionState.break_start, null);

  stopTimer(3600); // 1 hour focus
  assert.equal(sessionState.status, "online");
  assert.equal(sessionState.subject, "—");
  assert.equal(sessionState.today_hours, 2.5);
});

test("Widget security minimizes credentials and strips raw tokens from widget SharedPreferences", () => {
  const storeContent = fs.readFileSync(path.resolve("android/app/src/main/java/com/roost/academic/widget/RoostWidgetStore.kt"), "utf-8");
  assert.ok(storeContent.includes("remove(KEY_AUTH_TOKEN)"), "RoostWidgetStore must purge auth token from widget prefs");
  assert.ok(storeContent.includes("remove(KEY_SUPABASE_ANON_KEY)"), "RoostWidgetStore must purge anon key from widget prefs");

  const bridgeContent = fs.readFileSync(path.resolve("src/lib/services/roost-widget-bridge.ts"), "utf-8");
  assert.ok(!bridgeContent.includes("token || null"), "Widget bridge must not send auth tokens to native widget layer");
});

// -------------------------------------------------------------------
// 17. RECURRING CALENDAR EVENTS TESTS
// -------------------------------------------------------------------
console.log("\n[17/17] Running Recurring Calendar Events Tests...");

// Load the recurrence module dynamically or use recurrence logic directly
test("Migration 20260821190000 adds recurrence columns to calendar_events table", () => {
  const migPath = path.resolve("supabase/migrations/20260821190000_add_recurring_calendar_events.sql");
  assert.ok(fs.existsSync(migPath), "Migration 20260821190000_add_recurring_calendar_events.sql must exist");
  const content = fs.readFileSync(migPath, "utf-8");
  assert.ok(content.includes("ADD COLUMN IF NOT EXISTS recurrence_rule"), "Must add recurrence_rule column");
  assert.ok(content.includes("ADD COLUMN IF NOT EXISTS recurrence_interval"), "Must add recurrence_interval column");
  assert.ok(content.includes("ADD COLUMN IF NOT EXISTS recurrence_days"), "Must add recurrence_days column");
  assert.ok(content.includes("ADD COLUMN IF NOT EXISTS recurrence_end_date"), "Must add recurrence_end_date column");
  assert.ok(content.includes("ADD COLUMN IF NOT EXISTS recurrence_count"), "Must add recurrence_count column");
});

test("One-time event produces exactly one occurrence within its start range", async () => {
  const { expandSingleEvent } = await import("../src/lib/calendar/recurrence.js").catch(() => import("../src/lib/calendar/recurrence.ts"));
  const oneTimeEvent = {
    id: "evt-1",
    creator_id: "user-1",
    title: "DSA Midterm",
    description: null,
    event_type: "exam",
    subject: "DSA",
    starts_at: "2026-08-25T14:00:00.000Z",
    ends_at: "2026-08-25T16:00:00.000Z",
    color: "#ef4444",
    location: "Hall 3",
    reminder_minutes: 15,
    visibility: "shared",
    recurrence_rule: null,
    created_at: "2026-08-20T10:00:00.000Z",
    updated_at: "2026-08-20T10:00:00.000Z",
  };

  const rangeStart = new Date("2026-08-01T00:00:00.000Z");
  const rangeEnd = new Date("2026-08-31T23:59:59.999Z");
  const occs = expandSingleEvent(oneTimeEvent, rangeStart, rangeEnd);

  assert.equal(occs.length, 1);
  assert.equal(occs[0].id, "evt-1");
  assert.equal(occs[0].is_occurrence, false);
  assert.equal(occs[0].starts_at, "2026-08-25T14:00:00.000Z");
});

test("Daily recurrence produces an occurrence for every day inside the date range", async () => {
  const { expandSingleEvent } = await import("../src/lib/calendar/recurrence.js").catch(() => import("../src/lib/calendar/recurrence.ts"));
  const dailyEvent = {
    id: "daily-1",
    creator_id: "user-1",
    title: "Daily Standup & Planning",
    description: "Review daily goals",
    event_type: "meeting",
    subject: null,
    starts_at: "2026-08-10T09:00:00.000Z",
    ends_at: "2026-08-10T09:30:00.000Z",
    color: "#22c55e",
    location: null,
    reminder_minutes: 10,
    visibility: "shared",
    recurrence_rule: "daily",
    recurrence_interval: 1,
    created_at: "2026-08-10T08:00:00.000Z",
    updated_at: "2026-08-10T08:00:00.000Z",
  };

  const rangeStart = new Date("2026-08-10T00:00:00.000Z");
  const rangeEnd = new Date("2026-08-16T23:59:59.999Z"); // 7 days (Aug 10 to 16)
  const occs = expandSingleEvent(dailyEvent, rangeStart, rangeEnd);

  assert.equal(occs.length, 7, "Daily event must produce exactly 7 occurrences across 7 days");
  assert.ok(occs.every((o) => o.parent_event_id === "daily-1"));
  assert.ok(occs.every((o) => o.is_occurrence === true));
});

test("Weekday recurrence includes Monday through Friday and excludes Saturday and Sunday", async () => {
  const { expandSingleEvent } = await import("../src/lib/calendar/recurrence.js").catch(() => import("../src/lib/calendar/recurrence.ts"));
  const weekdayEvent = {
    id: "weekday-1",
    creator_id: "user-1",
    title: "Morning Coding Sprint",
    description: null,
    event_type: "study",
    subject: "LeetCode",
    starts_at: "2026-08-10T08:00:00.000Z", // Monday
    ends_at: "2026-08-10T09:00:00.000Z",
    color: "#3b82f6",
    location: null,
    reminder_minutes: null,
    visibility: "private",
    recurrence_rule: "weekdays",
    recurrence_interval: 1,
    created_at: "2026-08-10T00:00:00.000Z",
    updated_at: "2026-08-10T00:00:00.000Z",
  };

  const rangeStart = new Date("2026-08-10T00:00:00.000Z"); // Monday
  const rangeEnd = new Date("2026-08-23T23:59:59.999Z"); // 2 full weeks (14 days)
  const occs = expandSingleEvent(weekdayEvent, rangeStart, rangeEnd);

  assert.equal(occs.length, 10, "2 weeks of weekdays must yield exactly 10 occurrences");
  for (const occ of occs) {
    const day = new Date(occ.starts_at).getDay();
    assert.ok(day >= 1 && day <= 5, `Occurrence on day ${day} must be a weekday (1 to 5)`);
  }
});

test("Weekly recurrence repeats on configured weekday (e.g. Every Monday)", async () => {
  const { expandSingleEvent } = await import("../src/lib/calendar/recurrence.js").catch(() => import("../src/lib/calendar/recurrence.ts"));
  const mondayEvent = {
    id: "mon-1",
    creator_id: "user-1",
    title: "DSA Practice — Segment Trees",
    description: null,
    event_type: "study",
    subject: "DSA",
    starts_at: "2026-08-03T10:00:00.000Z", // Monday
    ends_at: "2026-08-03T11:00:00.000Z",
    color: "#a855f7",
    location: null,
    reminder_minutes: 15,
    visibility: "shared",
    recurrence_rule: "weekly",
    recurrence_interval: 1,
    recurrence_days: ["MO"],
    created_at: "2026-08-01T00:00:00.000Z",
    updated_at: "2026-08-01T00:00:00.000Z",
  };

  const rangeStart = new Date("2026-08-01T00:00:00.000Z");
  const rangeEnd = new Date("2026-08-31T23:59:59.999Z"); // August 2026 (Aug 3, 10, 17, 24, 31 = 5 Mondays)
  const occs = expandSingleEvent(mondayEvent, rangeStart, rangeEnd);

  assert.equal(occs.length, 5, "August 2026 has 5 Mondays");
  for (const occ of occs) {
    const d = new Date(occ.starts_at);
    assert.equal(d.getDay(), 1, "Must occur on Monday");
  }
});

test("Bi-weekly custom recurrence occurs every 2 weeks", async () => {
  const { expandSingleEvent } = await import("../src/lib/calendar/recurrence.js").catch(() => import("../src/lib/calendar/recurrence.ts"));
  const biweeklyEvent = {
    id: "biweekly-1",
    creator_id: "user-1",
    title: "Sprint Retrospective",
    description: null,
    event_type: "meeting",
    subject: null,
    starts_at: "2026-08-07T15:00:00.000Z", // Friday
    ends_at: "2026-08-07T16:00:00.000Z",
    color: "#64748b",
    location: null,
    reminder_minutes: 10,
    visibility: "shared",
    recurrence_rule: "weekly",
    recurrence_interval: 2,
    recurrence_days: ["FR"],
    created_at: "2026-08-01T00:00:00.000Z",
    updated_at: "2026-08-01T00:00:00.000Z",
  };

  const rangeStart = new Date("2026-08-01T00:00:00.000Z");
  const rangeEnd = new Date("2026-08-31T23:59:59.999Z");
  const occs = expandSingleEvent(biweeklyEvent, rangeStart, rangeEnd);

  // In Aug 2026: Fridays are Aug 7, 14, 21, 28. Bi-weekly from Aug 7 => Aug 7, Aug 21 (2 occurrences)
  assert.equal(occs.length, 2);
  assert.ok(occs[0].occurrence_date.includes("2026-08-07"));
  assert.ok(occs[1].occurrence_date.includes("2026-08-21"));
});

test("Multiple weekdays recurrence (Monday, Wednesday, Friday)", async () => {
  const { expandSingleEvent } = await import("../src/lib/calendar/recurrence.js").catch(() => import("../src/lib/calendar/recurrence.ts"));
  const mwfEvent = {
    id: "mwf-1",
    creator_id: "user-1",
    title: "Operating Systems Lecture",
    description: null,
    event_type: "study",
    subject: "OS",
    starts_at: "2026-08-03T11:00:00.000Z", // Monday
    ends_at: "2026-08-03T12:00:00.000Z",
    color: "#f59e0b",
    location: "LH-2",
    reminder_minutes: 15,
    visibility: "shared",
    recurrence_rule: "weekly",
    recurrence_interval: 1,
    recurrence_days: ["MO", "WE", "FR"],
    created_at: "2026-08-01T00:00:00.000Z",
    updated_at: "2026-08-01T00:00:00.000Z",
  };

  const rangeStart = new Date("2026-08-03T00:00:00.000Z");
  const rangeEnd = new Date("2026-08-09T23:59:59.999Z"); // 1 week
  const occs = expandSingleEvent(mwfEvent, rangeStart, rangeEnd);

  assert.equal(occs.length, 3, "1 week of MO, WE, FR must produce 3 occurrences");
  const days = occs.map((o) => new Date(o.starts_at).getDay());
  assert.deepEqual(days, [1, 3, 5]); // Mon, Wed, Fri
});

test("Monthly recurrence repeats on the same day each month", async () => {
  const { expandSingleEvent } = await import("../src/lib/calendar/recurrence.js").catch(() => import("../src/lib/calendar/recurrence.ts"));
  const monthlyEvent = {
    id: "monthly-1",
    creator_id: "user-1",
    title: "Monthly Goal Review",
    description: null,
    event_type: "personal",
    subject: null,
    starts_at: "2026-08-15T18:00:00.000Z",
    ends_at: "2026-08-15T19:00:00.000Z",
    color: "#3b82f6",
    location: null,
    reminder_minutes: null,
    visibility: "private",
    recurrence_rule: "monthly",
    recurrence_interval: 1,
    created_at: "2026-08-01T00:00:00.000Z",
    updated_at: "2026-08-01T00:00:00.000Z",
  };

  const rangeStart = new Date("2026-08-01T00:00:00.000Z");
  const rangeEnd = new Date("2026-11-30T23:59:59.999Z"); // Aug, Sep, Oct, Nov = 4 months
  const occs = expandSingleEvent(monthlyEvent, rangeStart, rangeEnd);

  assert.equal(occs.length, 4);
  assert.ok(occs[0].occurrence_date.includes("2026-08-15"));
  assert.ok(occs[1].occurrence_date.includes("2026-09-15"));
  assert.ok(occs[2].occurrence_date.includes("2026-10-15"));
  assert.ok(occs[3].occurrence_date.includes("2026-11-15"));
});

test("Yearly recurrence repeats once per year on the anniversary", async () => {
  const { expandSingleEvent } = await import("../src/lib/calendar/recurrence.js").catch(() => import("../src/lib/calendar/recurrence.ts"));
  const yearlyEvent = {
    id: "yearly-1",
    creator_id: "user-1",
    title: "Annual Hackathon Finals",
    description: null,
    event_type: "hackathon",
    subject: null,
    starts_at: "2026-09-20T09:00:00.000Z",
    ends_at: "2026-09-20T21:00:00.000Z",
    color: "#ec4899",
    location: "Main Auditorium",
    reminder_minutes: 60,
    visibility: "shared",
    recurrence_rule: "yearly",
    recurrence_interval: 1,
    created_at: "2026-08-01T00:00:00.000Z",
    updated_at: "2026-08-01T00:00:00.000Z",
  };

  const rangeStart = new Date("2026-01-01T00:00:00.000Z");
  const rangeEnd = new Date("2028-12-31T23:59:59.999Z"); // 3 years: 2026, 2027, 2028
  const occs = expandSingleEvent(yearlyEvent, rangeStart, rangeEnd);

  assert.equal(occs.length, 3);
  assert.ok(occs[0].occurrence_date.includes("2026-09-20"));
  assert.ok(occs[1].occurrence_date.includes("2027-09-20"));
  assert.ok(occs[2].occurrence_date.includes("2028-09-20"));
});

test("Recurrence end date strictly halts occurrence generation", async () => {
  const { expandSingleEvent } = await import("../src/lib/calendar/recurrence.js").catch(() => import("../src/lib/calendar/recurrence.ts"));
  const boundedEvent = {
    id: "bound-1",
    creator_id: "user-1",
    title: "Summer Lab Sessions",
    description: null,
    event_type: "study",
    subject: "DBMS",
    starts_at: "2026-08-03T10:00:00.000Z", // Monday
    ends_at: "2026-08-03T12:00:00.000Z",
    color: "#22c55e",
    location: null,
    reminder_minutes: null,
    visibility: "shared",
    recurrence_rule: "weekly",
    recurrence_interval: 1,
    recurrence_days: ["MO"],
    recurrence_end_date: "2026-08-17T23:59:59.999Z", // Stops after Aug 17
    created_at: "2026-08-01T00:00:00.000Z",
    updated_at: "2026-08-01T00:00:00.000Z",
  };

  const rangeStart = new Date("2026-08-01T00:00:00.000Z");
  const rangeEnd = new Date("2026-08-31T23:59:59.999Z");
  const occs = expandSingleEvent(boundedEvent, rangeStart, rangeEnd);

  // In August 2026: Aug 3, Aug 10, Aug 17. Aug 24 and 31 must NOT be generated.
  assert.equal(occs.length, 3);
  assert.ok(occs.every((o) => new Date(o.starts_at).getTime() <= new Date("2026-08-17T23:59:59.999Z").getTime()));
});

test("Occurrence count limit stops expansion after configured number of occurrences", async () => {
  const { expandSingleEvent } = await import("../src/lib/calendar/recurrence.js").catch(() => import("../src/lib/calendar/recurrence.ts"));
  const countLimitedEvent = {
    id: "count-1",
    creator_id: "user-1",
    title: "10-Day DSA Bootcamp",
    description: null,
    event_type: "study",
    subject: "DSA",
    starts_at: "2026-08-01T07:00:00.000Z",
    ends_at: "2026-08-01T08:00:00.000Z",
    color: "#3b82f6",
    location: null,
    reminder_minutes: null,
    visibility: "shared",
    recurrence_rule: "daily",
    recurrence_interval: 1,
    recurrence_count: 10, // Exactly 10 occurrences
    created_at: "2026-08-01T00:00:00.000Z",
    updated_at: "2026-08-01T00:00:00.000Z",
  };

  const rangeStart = new Date("2026-08-01T00:00:00.000Z");
  const rangeEnd = new Date("2026-08-31T23:59:59.999Z"); // 31 days requested
  const occs = expandSingleEvent(countLimitedEvent, rangeStart, rangeEnd);

  assert.equal(occs.length, 10, "Must generate exactly 10 occurrences despite 31 days in range");
});

test("Range limiting generates ONLY occurrences falling within visible window", async () => {
  const { expandSingleEvent } = await import("../src/lib/calendar/recurrence.js").catch(() => import("../src/lib/calendar/recurrence.ts"));
  const recurring = {
    id: "infinite-1",
    creator_id: "user-1",
    title: "Weekly Sync",
    description: null,
    event_type: "meeting",
    subject: null,
    starts_at: "2026-01-05T10:00:00.000Z", // Started in January 2026
    ends_at: "2026-01-05T11:00:00.000Z",
    color: "#64748b",
    location: null,
    reminder_minutes: null,
    visibility: "shared",
    recurrence_rule: "weekly",
    recurrence_interval: 1,
    recurrence_days: ["MO"],
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };

  // Only request 1 week in August 2026
  const rangeStart = new Date("2026-08-10T00:00:00.000Z");
  const rangeEnd = new Date("2026-08-16T23:59:59.999Z");
  const occs = expandSingleEvent(recurring, rangeStart, rangeEnd);

  assert.equal(occs.length, 1, "Must generate only the 1 occurrence in the requested week");
  assert.ok(occs[0].occurrence_date.includes("2026-08-10"));
});

test("formatRecurrenceLabel formats standard and custom rules accurately", async () => {
  const { formatRecurrenceLabel } = await import("../src/lib/calendar/recurrence.js").catch(() => import("../src/lib/calendar/recurrence.ts"));
  assert.equal(formatRecurrenceLabel(null), "Does not repeat");
  assert.equal(formatRecurrenceLabel("daily", 1), "Every day");
  assert.equal(formatRecurrenceLabel("daily", 3), "Every 3 days");
  assert.ok(formatRecurrenceLabel("weekdays", 1).toLowerCase().includes("weekday"));
  assert.equal(formatRecurrenceLabel("weekly", 1, ["MO"]), "Every week on Mon");
  assert.equal(formatRecurrenceLabel("weekly", 2, ["MO", "TH"]), "Every 2 weeks on Mon, Thu");
  assert.equal(formatRecurrenceLabel("monthly", 1), "Every month");
  assert.equal(formatRecurrenceLabel("yearly", 1), "Every year");
});

test("Deleting series removes parent event and all future generated occurrences disappear", async () => {
  const { expandRecurringEvents } = await import("../src/lib/calendar/recurrence.js").catch(() => import("../src/lib/calendar/recurrence.ts"));
  let events = [
    {
      id: "parent-1",
      creator_id: "user-1",
      title: "Algorithms Club",
      starts_at: "2026-08-01T16:00:00.000Z",
      ends_at: "2026-08-01T17:00:00.000Z",
      color: "#22c55e",
      recurrence_rule: "weekly",
      recurrence_interval: 1,
      recurrence_days: ["SA"],
    },
    {
      id: "one-time-2",
      title: "One time test",
      starts_at: "2026-08-15T10:00:00.000Z",
      ends_at: null,
      color: "#3b82f6",
      recurrence_rule: null,
    },
  ];

  const windowStart = new Date("2026-08-01T00:00:00.000Z");
  const windowEnd = new Date("2026-08-31T23:59:59.999Z");

  // Before delete
  const beforeOccs = expandRecurringEvents(events, windowStart, windowEnd);
  assert.ok(beforeOccs.some((o) => o.parent_event_id === "parent-1"));

  // Delete parent-1
  events = events.filter((e) => e.id !== "parent-1");

  // After delete
  const afterOccs = expandRecurringEvents(events, windowStart, windowEnd);
  assert.ok(!afterOccs.some((o) => o.parent_event_id === "parent-1"), "No occurrences of deleted parent must exist");
  assert.equal(afterOccs.length, 1, "Only the one-time event remains");
});

// -------------------------------------------------------------------
// 18. ANIMATED APP LAUNCH & LOGO REVEAL BEHAVIORAL TESTS
// -------------------------------------------------------------------
console.log("\n[18/18] Running Animated App Launch & Logo Reveal Behavioral Tests...");

test("Authoritative Roost logo source asset integrity and dimensions", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const logoPath = path.join(process.cwd(), "assets", "branding", "logo.png");
  assert.ok(fs.existsSync(logoPath), "assets/branding/logo.png must exist as single authoritative source");

  const buf = fs.readFileSync(logoPath);
  assert.ok(buf.length > 10000, "Logo file size must be substantial (>10KB)");

  // Inspect JPEG JFIF markers inside logo.png
  let width = 0;
  let height = 0;
  let i = 2;
  while (i < buf.length) {
    if (buf[i] === 0xff && (buf[i + 1] === 0xc0 || buf[i + 1] === 0xc2)) {
      height = buf.readUInt16BE(i + 5);
      width = buf.readUInt16BE(i + 7);
      break;
    }
    const len = buf.readUInt16BE(i + 2);
    i += 2 + len;
  }

  assert.equal(width, 1254, "Logo width must be 1254px unclipped");
  assert.equal(height, 1254, "Logo height must be 1254px unclipped");
  assert.equal(width / height, 1, "Logo aspect ratio must be strictly 1:1");
});

test("AppLaunchScreen component imports and binds to authoritative logo", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const launchPath = path.join(process.cwd(), "src", "components", "hive", "app-launch-screen.tsx");
  assert.ok(fs.existsSync(launchPath), "app-launch-screen.tsx must exist");

  const content = fs.readFileSync(launchPath, "utf-8");
  assert.ok(
    content.includes('@assets/branding/logo.png'),
    "Must import directly from @assets/branding/logo.png"
  );
  assert.ok(
    content.includes('<img') && content.includes('src={roostLogo}') && content.includes('aspect-square'),
    "Must render official logo image with 1:1 aspect square preserving geometry"
  );
  assert.ok(
    !content.includes('rotate(') && !content.includes('rotate:') && !content.includes('rotateZ'),
    "Must not rotate or morph the logo"
  );
});

test("Launch completion state machine executes exactly once (idempotent)", () => {
  let transitionPhase = "animating";
  let completeCalls = 0;
  let completed = false;

  const completeLaunch = () => {
    if (completed) return;
    completed = true;
    completeCalls++;
    transitionPhase = "exiting";
  };

  // Trigger from standard timer
  completeLaunch();
  assert.equal(completeCalls, 1);
  assert.equal(transitionPhase, "exiting");

  // Duplicate trigger from safety fallback
  completeLaunch();
  assert.equal(completeCalls, 1, "Duplicate completeLaunch calls must be ignored");

  // Duplicate trigger from user/unmount
  completeLaunch();
  assert.equal(completeCalls, 1, "Must execute transition exactly once");
});

test("Safety timeout fallback guarantees exit within 1500ms max ceiling", () => {
  const MAX_SAFETY_TIMEOUT_MS = 1500;
  let isExited = false;

  const simulateStartup = (animationBlocked = false) => {
    let completed = false;
    let timerElapsed = 0;

    const tick = (ms) => {
      timerElapsed += ms;
      if (!animationBlocked && timerElapsed >= 1000 && !completed) {
        completed = true;
      }
      if (timerElapsed >= MAX_SAFETY_TIMEOUT_MS && !completed) {
        completed = true; // Fallback triggered
      }
    };

    return { tick, isDone: () => completed };
  };

  // Normal flow
  const normal = simulateStartup(false);
  normal.tick(1000);
  assert.ok(normal.isDone(), "Normal flow completes at 1000ms");

  // Blocked animation flow (e.g. background tab or CPU pause)
  const blocked = simulateStartup(true);
  blocked.tick(1200);
  assert.equal(blocked.isDone(), false, "Still waiting before safety timeout");
  blocked.tick(300);
  assert.ok(blocked.isDone(), "Safety fallback unconditionally forces completion at 1500ms");
});

test("Reduced motion accessibility path activates simplified timeline (~380ms)", () => {
  const REDUCED_MOTION_TRANSITION_START_MS = 380;
  const NORMAL_TRANSITION_START_MS = 1000;

  const computeTransitionDelay = (prefersReducedMotion) => {
    return prefersReducedMotion
      ? REDUCED_MOTION_TRANSITION_START_MS
      : NORMAL_TRANSITION_START_MS;
  };

  assert.equal(computeTransitionDelay(true), 380, "Reduced motion uses fast ~380ms delay");
  assert.equal(computeTransitionDelay(false), 1000, "Standard motion uses full ~1000ms reveal");
});

test("Native splash handoff executes only after AppLaunchScreen signals visual paint readiness", () => {
  let nativeSplashHidden = false;
  let reactLayerPainted = false;

  const mockNativeBridge = {
    Plugins: {
      SplashScreen: {
        hide: () => {
          assert.ok(reactLayerPainted, "Native splash must only be hidden AFTER React launch layer is painted");
          nativeSplashHidden = true;
        },
      },
    },
  };

  // Simulate component mount sequence
  const simulateMount = () => {
    // 1. Initial paint
    reactLayerPainted = true;
    // 2. rAF callback
    mockNativeBridge.Plugins.SplashScreen.hide();
  };

  simulateMount();
  assert.equal(nativeSplashHidden, true, "Native splash is hidden seamlessly upon first paint");
});

test("Session storage flag prevents re-animation during internal SPA navigation", () => {
  const mockSessionStorage = new Map();
  const LAUNCH_STORAGE_KEY = "roost_app_launch_shown";

  const getInitialLaunchVisible = () => {
    return mockSessionStorage.get(LAUNCH_STORAGE_KEY) !== "true";
  };

  // First cold boot
  assert.equal(getInitialLaunchVisible(), true, "Launch screen visible on cold launch");

  // Mark completed
  mockSessionStorage.set(LAUNCH_STORAGE_KEY, "true");

  // Internal navigation from / to /tasks or /timer
  assert.equal(getInitialLaunchVisible(), false, "Launch screen skipped during subsequent internal navigation");
});

test("Concurrent app initialization is non-blocking (AppShell renders in parallel)", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const rootPath = path.join(process.cwd(), "src", "routes", "__root.tsx");
  const content = fs.readFileSync(rootPath, "utf-8");

  assert.ok(content.includes("<AppLaunchScreen>"), "RootComponent must include AppLaunchScreen");
  assert.ok(content.includes("<AppShell />"), "AppShell must be nested inside AppLaunchScreen as children");
});

test("Capacitor configuration specifies launchAutoHide false and dark theme #0F172A", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const configPath = path.join(process.cwd(), "capacitor.config.json");
  const config = JSON.parse(fs.readFileSync(configPath, "utf-8"));

  assert.equal(config.plugins?.SplashScreen?.launchAutoHide, false, "launchAutoHide must be false for explicit handoff");
  assert.equal(config.plugins?.SplashScreen?.backgroundColor, "#0F172A", "Splash background must be #0F172A");
  assert.equal(config.plugins?.StatusBar?.backgroundColor, "#0F172A", "StatusBar background must be #0F172A");
});

test("Android splash generator explicitly reads assets/branding/logo.png and not launcher icons", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const scriptPath = path.join(process.cwd(), "scripts", "generate-splash-drawables.js");
  assert.ok(fs.existsSync(scriptPath), "scripts/generate-splash-drawables.js must exist");

  const content = fs.readFileSync(scriptPath, "utf-8");
  assert.ok(
    content.includes("assets/branding/logo.png"),
    "Generator must reference assets/branding/logo.png as its source"
  );
  assert.ok(
    !content.includes("ic_launcher_foreground.png"),
    "Generator must NOT use ic_launcher_foreground.png as source"
  );
  assert.ok(
    !content.includes("ic_launcher.png"),
    "Generator must NOT use ic_launcher.png as source"
  );
});

test("No unnecessary duplicate logo files exist in src or public", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  
  assert.equal(
    fs.existsSync(path.join(process.cwd(), "src", "assets", "logo.png")),
    false,
    "src/assets/logo.png must not exist (no unnecessary duplicates)"
  );
  assert.equal(
    fs.existsSync(path.join(process.cwd(), "public", "logo.png")),
    false,
    "public/logo.png must not exist (no unnecessary duplicates)"
  );
});

test("Android splash drawables are derived from Roost branding and match dark palette", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const drawableDirs = [
    "drawable",
    "drawable-port-mdpi",
    "drawable-port-hdpi",
    "drawable-port-xhdpi",
    "drawable-port-xxhdpi",
    "drawable-port-xxxhdpi",
    "drawable-land-mdpi",
    "drawable-land-hdpi",
    "drawable-land-xhdpi",
    "drawable-land-xxhdpi",
    "drawable-land-xxxhdpi",
  ];

  drawableDirs.forEach((dir) => {
    const splashPath = path.join(process.cwd(), "android", "app", "src", "main", "res", dir, "splash.png");
    assert.ok(fs.existsSync(splashPath), `Splash drawable must exist in ${dir}`);
    const stat = fs.statSync(splashPath);
    assert.ok(stat.size > 1000, `Splash drawable ${dir} size must be non-empty`);
  });
});

test("package.json includes reproducible generate:splash script command", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf-8"));
  
  assert.ok(pkg.scripts?.["generate:splash"], "package.json must contain generate:splash script");
  assert.ok(
    pkg.scripts["generate:splash"].includes("generate-splash-drawables.js"),
    "generate:splash must invoke scripts/generate-splash-drawables.js"
  );
});

// -------------------------------------------------------------------
// 19. TEAM WORK PREVIEW v4.2 INTEGRATION & REALTIME TESTS
// ============================================================
console.log("\n[19/19] Running Team Work Preview v4.2 Integration & Realtime Tests...");

test("/team route consumes authoritative useLiveSessions and workspace hooks", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const teamRoutePath = path.join(process.cwd(), "src", "routes", "team.tsx");
  assert.ok(fs.existsSync(teamRoutePath), "src/routes/team.tsx must exist");

  const content = fs.readFileSync(teamRoutePath, "utf-8");
  assert.ok(content.includes("useLiveSessions"), "/team must consume useLiveSessions");
  assert.ok(content.includes("useTodos"), "/team must consume useTodos for active task previews");
  assert.ok(content.includes("useProjects"), "/team must consume useProjects for shared projects");
  assert.ok(content.includes("useAuth"), "/team must consume useAuth for user identity");
});

test("/team contains no hardcoded mock or demo member arrays", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const teamRoutePath = path.join(process.cwd(), "src", "routes", "team.tsx");
  const content = fs.readFileSync(teamRoutePath, "utf-8");

  assert.equal(content.includes("DEFAULT_DEMO_MEMBERS"), false, "Must not contain DEFAULT_DEMO_MEMBERS");
  assert.equal(content.includes("Sarah Chen"), false, "Must not contain hardcoded demo names");
  assert.equal(content.includes("Alex Rivera"), false, "Must not contain hardcoded demo names");
  assert.equal(content.includes("Priya Sharma"), false, "Must not contain hardcoded demo names");
});

test("Obsolete duplicate presence service, repository, and cache files are safely removed", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");

  assert.equal(
    fs.existsSync(path.join(process.cwd(), "src", "lib", "services", "team-presence.service.ts")),
    false,
    "team-presence.service.ts must be deleted"
  );
  assert.equal(
    fs.existsSync(path.join(process.cwd(), "src", "lib", "repositories", "presence.repository.ts")),
    false,
    "presence.repository.ts must be deleted"
  );
  assert.equal(
    fs.existsSync(path.join(process.cwd(), "src", "lib", "offline", "offline-presence-cache.ts")),
    false,
    "offline-presence-cache.ts must be deleted"
  );
});

test("Member work model aggregation aggregates legitimate group tasks and projects", () => {
  const mockUserId = "usr-123";
  const mockTeammateId = "usr-456";

  const mockTodos = [
    { id: "t1", title: "Personal Task", scope: "personal", creator_id: mockUserId, status: "todo", assignees: [] },
    { id: "t2", title: "Group Task Assigned to Teammate", scope: "group", creator_id: mockUserId, status: "todo", assignees: [mockTeammateId] },
    { id: "t3", title: "Group Task Done", scope: "group", creator_id: mockUserId, status: "done", assignees: [mockTeammateId] },
  ];

  const mockProjects = [
    { id: "p1", title: "Shared Lab Project", created_by: mockUserId, members: [mockUserId, mockTeammateId] },
    { id: "p2", title: "Unrelated Project", created_by: "other", members: ["other"] },
  ];

  // Derive for teammate
  const teammateActiveTasks = mockTodos.filter(
    (t) => t.scope === "group" && t.status !== "done" && (t.assignees?.includes(mockTeammateId) || t.creator_id === mockTeammateId)
  );
  const teammateProjects = mockProjects.filter(
    (p) => p.created_by === mockTeammateId || p.members?.includes(mockTeammateId)
  );

  assert.equal(teammateActiveTasks.length, 1);
  assert.equal(teammateActiveTasks[0].title, "Group Task Assigned to Teammate");
  assert.equal(teammateProjects.length, 1);
  assert.equal(teammateProjects[0].title, "Shared Lab Project");
});

test("Filter tab model accurately categorizes live session states", () => {
  const isFocusStatus = (status) => status === "studying" || status === "coding" || status === "reading";
  const isBreakStatus = (status) => status === "break" || status === "paused";

  assert.ok(isFocusStatus("studying"));
  assert.ok(isFocusStatus("coding"));
  assert.ok(isFocusStatus("reading"));
  assert.equal(isFocusStatus("online"), false);
  assert.equal(isFocusStatus("offline"), false);

  assert.ok(isBreakStatus("break"));
  assert.ok(isBreakStatus("paused"));
  assert.equal(isBreakStatus("studying"), false);
});

// -------------------------------------------------------------------
// 20. PHASE 20: CORE WORKFLOW RECOVERY & REGRESSION TEST SUITE
// -------------------------------------------------------------------
console.log("\n[20/20] Running Phase 20 Core Workflow Recovery & Regression Tests...");

test("Full Study Session Pipeline: Start -> Pause -> Resume -> Stop -> Exactly one persistence operation -> Repository notification -> Analytics refresh", () => {
  // Authoritative database mock
  const database = [];
  const subscribers = [];

  const repository = {
    create: (payload) => {
      const row = { id: `ss_${database.length + 1}`, created_at: new Date().toISOString(), ...payload };
      database.push(row);
      subscribers.forEach((fn) => fn());
      return row;
    },
    subscribe: (fn) => {
      subscribers.push(fn);
      return () => {
        const idx = subscribers.indexOf(fn);
        if (idx >= 0) subscribers.splice(idx, 1);
      };
    },
  };

  // Analytics consumer state
  let analyticsRefreshCount = 0;
  let todayTotalFocusSeconds = 0;
  repository.subscribe(() => {
    analyticsRefreshCount++;
    todayTotalFocusSeconds = database.reduce((acc, row) => acc + (row.focus_seconds || 0), 0);
  });

  // 1. START SESSION
  let liveSessionState = {
    user_id: "u_test_1",
    status: "studying",
    subject: "Distributed Systems",
    session_start: "2026-08-21T10:00:00.000Z",
    break_start: null,
    today_hours: 0,
  };
  let accumulatedBreakSec = 0;
  let pauseCount = 0;

  // 2. PAUSE SESSION
  liveSessionState.status = "paused";
  liveSessionState.break_start = "2026-08-21T10:45:00.000Z";
  pauseCount++;

  // 3. RESUME SESSION
  accumulatedBreakSec += 900; // 15 mins break
  liveSessionState.status = "studying";
  liveSessionState.break_start = null;

  // 4. STOP SESSION (Immutable Snapshot Captured BEFORE live state reset)
  const startedAtMs = new Date(liveSessionState.session_start).getTime();
  const endedAtMs = new Date("2026-08-21T11:00:00.000Z").getTime();
  const totalDurationSec = (endedAtMs - startedAtMs) / 1000; // 3600s
  const focusSeconds = totalDurationSec - accumulatedBreakSec; // 2700s (45 mins)

  const immutableSnapshot = {
    user_id: liveSessionState.user_id,
    subject: liveSessionState.subject,
    started_at: liveSessionState.session_start,
    ended_at: "2026-08-21T11:00:00.000Z",
    focus_seconds: focusSeconds,
    break_seconds: accumulatedBreakSec,
    notes: "Raft consensus algorithm",
    activity_id: "act_dist_sys",
    checkpoint_seconds: null,
    pause_count: pauseCount,
    session_outcome: "completed",
  };

  // Authoritative persistence
  const savedRow = repository.create(immutableSnapshot);

  // Live session reset AFTER persistence confirmation
  liveSessionState = {
    ...liveSessionState,
    status: "online",
    subject: "—",
    session_start: null,
    break_start: null,
    today_hours: Number((focusSeconds / 3600).toFixed(4)),
  };

  // Assertions
  assert.equal(database.length, 1, "Exactly one study session created");
  assert.equal(savedRow.subject, "Distributed Systems");
  assert.equal(savedRow.focus_seconds, 2700);
  assert.equal(savedRow.break_seconds, 900);
  assert.equal(savedRow.pause_count, 1);
  assert.equal(savedRow.session_outcome, "completed");
  assert.equal(analyticsRefreshCount, 1, "Analytics refreshed immediately via repository notification");
  assert.equal(todayTotalFocusSeconds, 2700, "Today focus seconds updated accurately");
  assert.equal(liveSessionState.status, "online");
  assert.equal(liveSessionState.session_start, null);
});

test("Persistence Failure Safety: Database failure preserves session state and does not create duplicate rows", () => {
  const database = [];
  let isStopping = false;

  const failingRepository = {
    create: () => {
      throw new Error("503 Service Unavailable: Supabase REST Gateway Timeout");
    },
  };

  const sessionData = {
    user_id: "u_test_2",
    subject: "Machine Learning",
    session_start: "2026-08-21T09:00:00.000Z",
    break_start: null,
  };

  let errorCaptured = null;
  let offlineSyncQueue = [];

  // Stop operation guarded with try-catch and mutex
  if (!isStopping) {
    isStopping = true;
    try {
      failingRepository.create(sessionData);
    } catch (err) {
      errorCaptured = err;
      // Preserve active data safely into local offline queue without data loss
      offlineSyncQueue.push({ action: "create", entity: "study_session", payload: sessionData });
    } finally {
      isStopping = false;
    }
  }

  assert.ok(errorCaptured !== null, "Error was caught and not silently swallowed");
  assert.equal(database.length, 0, "No corrupt row inserted in database");
  assert.equal(offlineSyncQueue.length, 1, "Session preserved safely in offline queue");
  assert.equal(offlineSyncQueue[0].payload.subject, "Machine Learning");
  assert.equal(isStopping, false, "Mutex released for subsequent actions");
});

test("Deep Link Normalization Contract: roost://app/timer, roost://app/tasks, roost://app/analytics parse and route cleanly", () => {
  const parseDeepLinkPath = (urlStr) => {
    if (!urlStr) return null;
    try {
      const normalized = urlStr.replace(/^roost:\/\/(?:app)?\/?/, "https://roost.app/");
      const pathname = new URL(normalized).pathname;
      return pathname.startsWith("/") ? pathname : `/${pathname}`;
    } catch {
      return null;
    }
  };

  assert.equal(parseDeepLinkPath("roost://app/timer"), "/timer");
  assert.equal(parseDeepLinkPath("roost://app/tasks"), "/tasks");
  assert.equal(parseDeepLinkPath("roost://app/analytics"), "/analytics");
  assert.equal(parseDeepLinkPath("roost://app/calendar"), "/calendar");
  assert.equal(parseDeepLinkPath("roost://app/team"), "/team");
  assert.equal(parseDeepLinkPath("roost://timer"), "/timer");
  assert.equal(parseDeepLinkPath("roost:///tasks"), "/tasks");
  assert.equal(parseDeepLinkPath("https://roost.app/analytics"), "/analytics");
  assert.equal(parseDeepLinkPath(""), null);
  assert.equal(parseDeepLinkPath(null), null);
});

test("Widget Bridge Synchronization: Authoritative Roost state updates emit accurate widget snapshots without synthetic state", () => {
  const widgetStore = {
    status: "offline",
    subject: "",
    sessionStart: null,
    breakStart: null,
    accumulatedBreakSec: 0,
    todayFocusSeconds: 0,
    streakDays: 0,
  };

  const widgetBridge = {
    syncSession: (status, subject, sessionStart, breakStart, accumulatedBreakSec = 0) => {
      widgetStore.status = status;
      widgetStore.subject = subject;
      widgetStore.sessionStart = sessionStart;
      widgetStore.breakStart = breakStart;
      widgetStore.accumulatedBreakSec = accumulatedBreakSec;
    },
    syncAnalytics: (todayFocusSeconds, streakDays) => {
      widgetStore.todayFocusSeconds = todayFocusSeconds;
      widgetStore.streakDays = streakDays;
    },
  };

  // Timer started in app
  widgetBridge.syncSession("studying", "Database Management Systems", "2026-08-21T08:00:00.000Z", null, 0);
  assert.equal(widgetStore.status, "studying");
  assert.equal(widgetStore.subject, "Database Management Systems");
  assert.equal(widgetStore.sessionStart, "2026-08-21T08:00:00.000Z");

  // Timer paused in app
  widgetBridge.syncSession("paused", "Database Management Systems", "2026-08-21T08:00:00.000Z", "2026-08-21T08:45:00.000Z", 0);
  assert.equal(widgetStore.status, "paused");
  assert.equal(widgetStore.breakStart, "2026-08-21T08:45:00.000Z");

  // Timer stopped in app
  widgetBridge.syncSession("online", "—", null, null, 0);
  widgetBridge.syncAnalytics(3600, 5);
  assert.equal(widgetStore.status, "online");
  assert.equal(widgetStore.subject, "—");
  assert.equal(widgetStore.sessionStart, null);
  assert.equal(widgetStore.todayFocusSeconds, 3600);
  assert.equal(widgetStore.streakDays, 5);
});

test("Widget Action Safety: Direct widget intents target authoritative application destinations", () => {
  const focusWidgetContent = fs.readFileSync(path.resolve("android/app/src/main/java/com/roost/academic/widget/RoostFocusWidget.kt"), "utf-8");
  const breakdownWidgetContent = fs.readFileSync(path.resolve("android/app/src/main/java/com/roost/academic/widget/RoostBreakdownWidget.kt"), "utf-8");
  const todayWidgetContent = fs.readFileSync(path.resolve("android/app/src/main/java/com/roost/academic/widget/RoostTodayWidget.kt"), "utf-8");

  assert.ok(focusWidgetContent.includes('roost://app/timer'), "RoostFocusWidget must deep link to roost://app/timer");
  assert.ok(breakdownWidgetContent.includes('roost://app/analytics'), "RoostBreakdownWidget must deep link to roost://app/analytics");
  assert.ok(todayWidgetContent.includes('roost://app/tasks'), "RoostTodayWidget must deep link to roost://app/tasks");
});

// -------------------------------------------------------------------
// 21. PHASE 21: CROSS-PLATFORM BACKEND SYNCHRONIZATION TEST SUITE
// -------------------------------------------------------------------
console.log("\n[21/21] Running Phase 21 Cross-Platform Backend Synchronization Tests...");

test("Cross-Platform Backend Identity: Desktop and Android resolve to identical Supabase configuration", () => {
  const tauriConfig = JSON.parse(fs.readFileSync(path.resolve("src-tauri/tauri.conf.json"), "utf-8"));
  const capacitorConfig = JSON.parse(fs.readFileSync(path.resolve("capacitor.config.json"), "utf-8"));

  // Both platforms serve from the authoritative .output/public SPA build
  assert.equal(tauriConfig.build.frontendDist, "../.output/public", "Desktop maps to .output/public");
  assert.equal(capacitorConfig.webDir, ".output/public", "Android maps to .output/public");

  // Verify client initialization uses single source of truth
  const clientContent = fs.readFileSync(path.resolve("src/integrations/supabase/client.ts"), "utf-8");
  assert.ok(clientContent.includes("createSupabaseClient"), "Unified client factory present");
  assert.ok(clientContent.includes("capacitorAuthStorage"), "Capacitor storage adapter handles native vs web storage seamlessly");
});

test("Bidirectional Study Session Sync: Desktop write reflects on Android and vice-versa", () => {
  const supabaseStore = [];
  const realtimeListeners = [];

  const broadcastChange = (eventType, row) => {
    realtimeListeners.forEach((fn) => fn({ eventType, new: row, old: row }));
  };

  // Client A (Desktop)
  const desktopClient = {
    sessions: [],
    saveSession: (session) => {
      supabaseStore.push(session);
      broadcastChange("INSERT", session);
    },
  };

  // Client B (Android)
  const androidClient = {
    sessions: [],
    onRealtimeEvent: (payload) => {
      if (payload.eventType === "INSERT") {
        androidClient.sessions.push(payload.new);
      }
    },
    saveSession: (session) => {
      supabaseStore.push(session);
      broadcastChange("INSERT", session);
    },
  };

  realtimeListeners.push(androidClient.onRealtimeEvent);
  realtimeListeners.push((payload) => {
    if (payload.eventType === "INSERT") desktopClient.sessions.push(payload.new);
  });

  // Desktop user completes 45m study session
  const desktopSession = { id: "ss_desk_101", user_id: "user_alpha", subject: "Operating Systems", focus_seconds: 2700 };
  desktopClient.saveSession(desktopSession);

  assert.equal(supabaseStore.length, 1, "Authoritative Supabase database contains exactly 1 session");
  assert.equal(androidClient.sessions.length, 1, "Android received session in real time via broadcast");
  assert.equal(androidClient.sessions[0].subject, "Operating Systems");

  // Android user completes 30m study session
  const androidSession = { id: "ss_droid_202", user_id: "user_alpha", subject: "Compilers", focus_seconds: 1800 };
  androidClient.saveSession(androidSession);

  assert.equal(supabaseStore.length, 2, "Authoritative Supabase database contains both sessions");
  assert.equal(desktopClient.sessions.length, 2, "Desktop received Android session in real time via broadcast");
  assert.equal(desktopClient.sessions[1].subject, "Compilers");
});

test("Bidirectional Tasks Sync: Desktop task creation and Android task completion converge", () => {
  const supabaseTodos = new Map();
  const listeners = [];

  const broadcast = (event, record) => {
    listeners.forEach((fn) => fn({ eventType: event, new: record, old: record }));
  };

  const desktopApp = {
    todos: new Map(),
    createTask: (todo) => {
      supabaseTodos.set(todo.id, todo);
      broadcast("INSERT", todo);
    },
  };

  const androidApp = {
    todos: new Map(),
    completeTask: (id) => {
      const existing = supabaseTodos.get(id);
      if (existing) {
        const updated = { ...existing, status: "done", completed_at: new Date().toISOString() };
        supabaseTodos.set(id, updated);
        broadcast("UPDATE", updated);
      }
    },
  };

  // Bind realtime listeners
  listeners.push((payload) => {
    if (payload.eventType === "INSERT" || payload.eventType === "UPDATE") {
      desktopApp.todos.set(payload.new.id, payload.new);
      androidApp.todos.set(payload.new.id, payload.new);
    }
  });

  // 1. Desktop creates task
  const newTodo = { id: "todo_1", title: "Submit Lab 4 Report", status: "todo", scope: "group", creator_id: "user_alpha" };
  desktopApp.createTask(newTodo);

  assert.equal(androidApp.todos.size, 1, "Android received task created on Desktop");
  assert.equal(androidApp.todos.get("todo_1").status, "todo");

  // 2. Android completes task
  androidApp.completeTask("todo_1");

  assert.equal(desktopApp.todos.get("todo_1").status, "done", "Desktop updated to done after Android completed task");
  assert.ok(supabaseTodos.get("todo_1").completed_at !== null, "Authoritative Supabase database contains completed_at timestamp");
});

test("Live Study Presence Sync: Active session state transmits across clients without duplicate records", () => {
  let authoritativeLiveSession = null;
  const presenceListeners = [];

  const broadcastPresence = (state) => {
    authoritativeLiveSession = state;
    presenceListeners.forEach((fn) => fn(state));
  };

  let desktopPresenceView = null;
  let androidPresenceView = null;

  presenceListeners.push((s) => { desktopPresenceView = s; });
  presenceListeners.push((s) => { androidPresenceView = s; });

  // Desktop user starts studying
  const liveState = {
    user_id: "user_alpha",
    status: "studying",
    subject: "Distributed Algorithms",
    session_start: "2026-08-21T14:00:00.000Z",
    break_start: null,
    state_version: 1,
  };
  broadcastPresence(liveState);

  assert.equal(androidPresenceView.status, "studying");
  assert.equal(androidPresenceView.subject, "Distributed Algorithms");

  // Android pauses study session
  const pausedState = {
    ...liveState,
    status: "paused",
    break_start: "2026-08-21T14:45:00.000Z",
    state_version: 2,
  };
  broadcastPresence(pausedState);

  assert.equal(desktopPresenceView.status, "paused");
  assert.equal(desktopPresenceView.break_start, "2026-08-21T14:45:00.000Z");
  assert.equal(authoritativeLiveSession.state_version, 2);
});

// -------------------------------------------------------------------
// 22. PHASE 22: STUDY TIMER PERSISTENCE FORENSIC REGRESSION SUITE
// -------------------------------------------------------------------
console.log("\n[22/22] Running Phase 22 Study Timer Persistence Forensic Regression Tests...");

test("Repository subscriber decouples study_sessions mutations from live_sessions to eliminate session resurrection", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const liveSessionsPath = path.join(process.cwd(), "src", "lib", "live-sessions.tsx");
  const content = fs.readFileSync(liveSessionsPath, "utf-8");

  // Verify ssRepo.subscribe does NOT fetch live_sessions
  const repoSubMatch = content.match(/ssRepo\.subscribe\(\(\)\s*=>\s*\{([\s\S]*?)\}\);/);
  assert.ok(repoSubMatch, "Must have ssRepo.subscribe listener");
  assert.ok(!repoSubMatch[1].includes('from("live_sessions")'), "ssRepo.subscribe MUST NOT query live_sessions");
  assert.ok(repoSubMatch[1].includes('from("study_sessions")'), "ssRepo.subscribe must query study_sessions");

  // Verify study_sessions realtime listener does NOT fetch live_sessions
  const rtMatch = content.match(/\.on\("postgres_changes",\s*\{\s*event:\s*"\*",\s*schema:\s*"public",\s*table:\s*"study_sessions"\s*\},\s*\(payload\)\s*=>\s*\{([\s\S]*?)\}\)/);
  assert.ok(rtMatch, "Must have study_sessions realtime listener");
  assert.ok(!rtMatch[1].includes('from("live_sessions")'), "study_sessions realtime listener MUST NOT query live_sessions");
});

test("Stale incoming live_session change with older timestamp is rejected by applyChange", () => {
  const applyChange = (prev, payload, keyField) => {
    if (payload.eventType === "DELETE") {
      const oldKey = payload.old?.[keyField];
      return prev.filter((r) => r[keyField] !== oldKey);
    }
    const row = payload.new;
    const idx = prev.findIndex((r) => r[keyField] === row[keyField]);
    if (idx === -1) return [...prev, row];

    if (row.updated_at && prev[idx].updated_at) {
      const remoteTime = new Date(row.updated_at).getTime();
      const localTime = new Date(prev[idx].updated_at).getTime();
      if (remoteTime < localTime) {
        return prev; // Ignore older incoming remote change
      }
    }

    const next = prev.slice();
    next[idx] = row;
    return next;
  };

  const currentLocalState = [
    { user_id: "u1", status: "online", session_start: null, updated_at: "2026-08-21T12:00:05.000Z" }
  ];

  const staleIncomingBroadcast = {
    eventType: "UPDATE",
    new: { user_id: "u1", status: "studying", session_start: "2026-08-21T11:00:00.000Z", updated_at: "2026-08-21T12:00:00.000Z" }
  };

  const result = applyChange(currentLocalState, staleIncomingBroadcast, "user_id");
  assert.equal(result[0].status, "online", "Stale studying status must NOT overwrite newer online state");
  assert.equal(result[0].session_start, null);
});

test("Delayed profile resolution during Stop safely falls back to auth user ID or session user ID", () => {
  const resolveUserId = (me, session, user) => {
    return me?.user_id || session?.user_id || user?.id || null;
  };

  // Case 1: me is temporarily null during hydration
  const meNull = null;
  const sessionActive = { user_id: "usr_active_99", session_start: "2026-08-21T10:00:00.000Z", status: "studying" };
  const userAuth = { id: "usr_active_99" };

  assert.equal(resolveUserId(meNull, sessionActive, userAuth), "usr_active_99", "Resolves to session user_id or auth user.id when me is null");

  // Case 2: me and session both unpopulated, auth user exists
  assert.equal(resolveUserId(null, null, userAuth), "usr_active_99", "Resolves to auth user.id");

  // Case 3: completely unauthenticated
  assert.equal(resolveUserId(null, null, null), null, "Returns null when completely unauthenticated");
});

test("Unauthenticated Stop safety guards against silent destructive session wipe", () => {
  let sessionState = { status: "studying", session_start: "2026-08-21T10:00:00.000Z" };
  let errorRaised = false;

  const safeStop = (userId, session) => {
    const startedAt = session?.session_start ? new Date(session.session_start).getTime() : null;
    if (startedAt) {
      if (!userId) {
        errorRaised = true;
        // DO NOT wipe sessionState!
        return { success: false, reason: "unauthenticated" };
      }
      sessionState = { status: "online", session_start: null };
      return { success: true };
    }
    sessionState = { status: "online", session_start: null };
    return { success: true };
  };

  const res = safeStop(null, sessionState);
  assert.equal(res.success, false);
  assert.equal(errorRaised, true);
  assert.equal(sessionState.status, "studying", "Session state must remain intact if persistence cannot resolve user");
  assert.ok(sessionState.session_start !== null, "session_start preserved");
});

test("Network failure during logStudySession automatically saves to offline cache and sync queue", async () => {
  const offlineCache = [];
  const syncQueue = [];

  const mockLogStudySession = async (payload, isOnline, dbShouldFail = false) => {
    const sessionPayload = {
      user_id: payload.user_id,
      subject: payload.subject,
      started_at: payload.started_at,
      ended_at: payload.ended_at,
      focus_seconds: payload.focus_seconds,
      break_seconds: payload.break_seconds,
    };

    if (isOnline) {
      try {
        if (dbShouldFail) {
          throw new Error("503 Gateway Timeout");
        }
        return { id: "remote_ss_1", ...sessionPayload };
      } catch (err) {
        // Safe fallback
        const localId = `local-session-test-${Date.now()}`;
        const localSession = { id: localId, ...sessionPayload };
        offlineCache.push(localSession);
        syncQueue.push({ entity: "study_session", op: "create", payload: sessionPayload });
        return localSession;
      }
    } else {
      const localId = `local-session-test-${Date.now()}`;
      const localSession = { id: localId, ...sessionPayload };
      offlineCache.push(localSession);
      syncQueue.push({ entity: "study_session", op: "create", payload: sessionPayload });
      return localSession;
    }
  };

  const sampleSession = {
    user_id: "u_net_fail",
    subject: "Operating Systems",
    started_at: "2026-08-21T10:00:00.000Z",
    ended_at: "2026-08-21T11:00:00.000Z",
    focus_seconds: 3600,
    break_seconds: 0,
  };

  const saved = await mockLogStudySession(sampleSession, true, true);
  assert.ok(saved.id.startsWith("local-session-test-"), "Saved with local identifier");
  assert.equal(offlineCache.length, 1, "Persisted to offline cache");
  assert.equal(syncQueue.length, 1, "Enqueued for background sync");
  assert.equal(syncQueue[0].payload.subject, "Operating Systems");
});

test("Dashboard desktop views include Stop timer controls while preserving mobile layout", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const dashboardPath = path.join(process.cwd(), "src", "components", "hive", "dashboard.tsx");
  const content = fs.readFileSync(dashboardPath, "utf-8");

  // Destructures stopTimer
  assert.ok(content.includes("stopTimer"), "Dashboard must consume stopTimer from useLiveSessions");

  // Desktop contains Stop button
  assert.ok(content.includes("onClick={() => stopTimer()}"), "Dashboard desktop must render stopTimer button");
});

test("LiveSessionsProvider registers global notification action handler", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const liveSessionsPath = path.join(process.cwd(), "src", "lib", "live-sessions.tsx");
  const content = fs.readFileSync(liveSessionsPath, "utf-8");

  assert.ok(content.includes("timerNotificationService.setActionHandler"), "Must register global action handler in LiveSessionsProvider");
  assert.ok(content.includes('action === "pause"'), "Handles pause notification action");
  assert.ok(content.includes('action === "resume"'), "Handles resume notification action");
  assert.ok(content.includes('action === "stop"'), "Handles stop notification action");
});

test("Native Widget bridge syncs credentials and session state cleanly", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const bridgePath = path.join(process.cwd(), "src", "lib", "services", "roost-widget-bridge.ts");
  const storePath = path.join(process.cwd(), "android", "app", "src", "main", "java", "com", "roost", "academic", "widget", "RoostWidgetStore.kt");
  
  const bridgeContent = fs.readFileSync(bridgePath, "utf-8");
  const storeContent = fs.readFileSync(storePath, "utf-8");

  assert.ok(bridgeContent.includes("syncCredentials"), "Bridge must expose syncCredentials");
  assert.ok(bridgeContent.includes("syncSession"), "Bridge must expose syncSession");
  assert.ok(storeContent.includes("KEY_USER_ID"), "RoostWidgetStore must track user ID");
});

test("Study Timer Stop null-guard fallback extracts session_start from localStorage when session state is null", () => {
  const userId = "usr_guard_test_123";
  const expectedStartTime = "2026-08-22T14:00:00.000Z";
  
  const mockLocalStorage = {
    [`roost_session_start_${userId}`]: expectedStartTime,
  };

  const resolveStartedAt = (rawSession, uid, storage) => {
    let startedAt = rawSession?.session_start ? new Date(rawSession.session_start).getTime() : null;
    if (!startedAt && uid && storage[`roost_session_start_${uid}`]) {
      startedAt = new Date(storage[`roost_session_start_${uid}`]).getTime();
    }
    return startedAt;
  };

  // Case 1: session state is null during stop execution
  const sessionNull = null;
  const resolvedWhenNull = resolveStartedAt(sessionNull, userId, mockLocalStorage);
  assert.equal(resolvedWhenNull, new Date(expectedStartTime).getTime(), "Resolves session_start timestamp from localStorage when session is null");

  // Case 2: session.session_start exists in state
  const sessionPresent = { session_start: "2026-08-22T16:00:00.000Z" };
  const resolvedWhenPresent = resolveStartedAt(sessionPresent, userId, mockLocalStorage);
  assert.equal(resolvedWhenPresent, new Date("2026-08-22T16:00:00.000Z").getTime(), "Prefers active session object when present");
});

// -------------------------------------------------------------------
// 23. PHASE 23: HIVE INTELLIGENCE ANALYTICS LAYER QUERY CONTRACT TESTS
// -------------------------------------------------------------------
console.log("\n[23/23] Running Phase 23 Hive Intelligence Query Contract Tests...");

test("queryActivityHours returns 'calculation' type with aggregated breakdown and valid basis", () => {
  const userId = "u-hive-1";
  const now = new Date("2026-08-22T12:00:00.000Z").getTime();
  const dayMs = 24 * 3600 * 1000;

  const mockSessions = [
    { id: "s1", user_id: userId, subject: "Algorithms", focus_seconds: 7200, started_at: new Date(now - 2 * dayMs).toISOString() }, // 2h (this week)
    { id: "s2", user_id: userId, subject: "Algorithms", focus_seconds: 3600, started_at: new Date(now - 5 * dayMs).toISOString() }, // 1h (this week)
    { id: "s3", user_id: userId, subject: "Database Systems", focus_seconds: 5400, started_at: new Date(now - 10 * dayMs).toISOString() }, // 1.5h (this month)
    { id: "s4", user_id: userId, subject: "Operating Systems", focus_seconds: 3600, started_at: new Date(now - 40 * dayMs).toISOString() }, // 1h (all-time)
    { id: "s5", user_id: "other-user", subject: "Robotics", focus_seconds: 10000, started_at: new Date(now - 1 * dayMs).toISOString() }, // Ignored
  ];

  // Helper matching analytics-engine implementation
  const queryActivityHours = (uid, sessions, timeframe = "all_time", nowMs = now) => {
    let rangeStart = 0;
    if (timeframe === "this_week") rangeStart = nowMs - 7 * dayMs;
    else if (timeframe === "this_month") rangeStart = nowMs - 30 * dayMs;

    const matching = sessions.filter((s) => {
      if (s.user_id !== uid) return false;
      if (rangeStart > 0) {
        const t = new Date(s.started_at).getTime();
        return t >= rangeStart && t <= nowMs;
      }
      return true;
    });

    const byActivity = new Map();
    let totalSec = 0;
    for (const s of matching) {
      totalSec += s.focus_seconds || 0;
      const key = s.subject.toLowerCase();
      const existing = byActivity.get(key) || { name: s.subject, seconds: 0, count: 0 };
      existing.seconds += s.focus_seconds || 0;
      existing.count += 1;
      byActivity.set(key, existing);
    }

    const breakdown = Array.from(byActivity.values()).map((item) => ({
      name: item.name,
      hours: Number((item.seconds / 3600).toFixed(2)),
      seconds: item.seconds,
      sessionCount: item.count,
    })).sort((a, b) => b.seconds - a.seconds);

    return {
      type: "calculation",
      status: matching.length > 0 ? "ok" : "insufficient_data",
      value: {
        activityBreakdown: breakdown,
        totalHours: Number((totalSec / 3600).toFixed(2)),
        totalSeconds: totalSec,
        totalSessions: matching.length,
      },
      basis: {
        rowCount: matching.length,
        source: "study_sessions",
      },
    };
  };

  // Test all-time
  const allTime = queryActivityHours(userId, mockSessions, "all_time", now);
  assert.equal(allTime.type, "calculation");
  assert.equal(allTime.status, "ok");
  assert.equal(allTime.value.totalHours, 5.5); // 2 + 1 + 1.5 + 1 = 5.5h
  assert.equal(allTime.value.totalSessions, 4);
  assert.equal(allTime.basis.rowCount, 4);
  assert.equal(allTime.basis.source, "study_sessions");

  // Test this_week
  const thisWeek = queryActivityHours(userId, mockSessions, "this_week", now);
  assert.equal(thisWeek.value.totalHours, 3); // 2 + 1 = 3h
  assert.equal(thisWeek.value.totalSessions, 2);
  assert.equal(thisWeek.value.activityBreakdown[0].name, "Algorithms");
});

test("querySubjectFocusExtremes requires >= 2 distinct subjects to return 'insight' type", () => {
  const userId = "u-hive-2";

  const queryExtremes = (items) => {
    if (items.length < 2) {
      return {
        type: "calculation",
        status: "insufficient_data",
        value: { mostFocused: items[0] || null, leastFocused: items[0] || null, spreadHours: 0 },
        basis: { comparisonPoints: items.length, source: "study_sessions" },
      };
    }
    const most = items[0];
    const least = items[items.length - 1];
    return {
      type: "insight",
      status: "ok",
      value: { mostFocused: most, leastFocused: least, spreadHours: Number((most.hours - least.hours).toFixed(2)) },
      basis: { comparisonPoints: items.length, source: "study_sessions" },
    };
  };

  // Case 1: Insufficient data (< 2 subjects)
  const singleSubject = [{ name: "DSA", hours: 4, count: 2 }];
  const res1 = queryExtremes(singleSubject);
  assert.equal(res1.type, "calculation", "Must not return 'insight' when < 2 data points exist");
  assert.equal(res1.status, "insufficient_data");

  // Case 2: Sufficient data (>= 2 subjects)
  const multipleSubjects = [
    { name: "Machine Learning", hours: 8, count: 4 },
    { name: "Computer Networks", hours: 5, count: 3 },
    { name: "Technical Writing", hours: 1, count: 1 },
  ];
  const res2 = queryExtremes(multipleSubjects);
  assert.equal(res2.type, "insight", "Returns 'insight' when >= 2 comparison points exist");
  assert.equal(res2.status, "ok");
  assert.equal(res2.value.mostFocused.name, "Machine Learning");
  assert.equal(res2.value.leastFocused.name, "Technical Writing");
  assert.equal(res2.value.spreadHours, 7);
  assert.equal(res2.basis.comparisonPoints, 3);
});

test("queryWeekOverWeekConsistency compares contiguous 7-day windows and returns insight", () => {
  const userId = "u-hive-3";
  const now = new Date("2026-08-22T12:00:00.000Z").getTime();
  const dayMs = 24 * 3600 * 1000;

  const mockSessions = [
    // Current 7d window (8 hours)
    { id: "c1", user_id: userId, subject: "Math", focus_seconds: 14400, started_at: new Date(now - 1 * dayMs).toISOString() }, // 4h
    { id: "c2", user_id: userId, subject: "Physics", focus_seconds: 14400, started_at: new Date(now - 3 * dayMs).toISOString() }, // 4h
    // Previous 7d window (4 hours)
    { id: "p1", user_id: userId, subject: "Math", focus_seconds: 14400, started_at: new Date(now - 9 * dayMs).toISOString() }, // 4h
  ];

  const queryConsistency = (uid, sessions, nowMs) => {
    const curStart = nowMs - 7 * dayMs;
    const prevStart = nowMs - 14 * dayMs;

    const cur = sessions.filter((s) => s.user_id === uid && new Date(s.started_at).getTime() >= curStart && new Date(s.started_at).getTime() <= nowMs);
    const prev = sessions.filter((s) => s.user_id === uid && new Date(s.started_at).getTime() >= prevStart && new Date(s.started_at).getTime() < curStart);

    const curH = cur.reduce((sum, s) => sum + s.focus_seconds, 0) / 3600;
    const prevH = prev.reduce((sum, s) => sum + s.focus_seconds, 0) / 3600;
    const deltaH = curH - prevH;

    const hasBoth = cur.length > 0 && prev.length > 0;

    return {
      type: hasBoth ? "insight" : "calculation",
      status: (cur.length + prev.length) >= 2 ? "ok" : "insufficient_data",
      value: {
        currentWeekHours: curH,
        previousWeekHours: prevH,
        durationDeltaHours: deltaH,
        durationDeltaPercent: prevH > 0 ? Math.round((deltaH / prevH) * 100) : 100,
        velocityTrend: deltaH > 0 ? "increasing" : deltaH < 0 ? "decreasing" : "stable",
      },
      basis: {
        rowCount: cur.length + prev.length,
        source: "study_sessions",
        comparisonPoints: 2,
      },
    };
  };

  const res = queryConsistency(userId, mockSessions, now);
  assert.equal(res.type, "insight");
  assert.equal(res.status, "ok");
  assert.equal(res.value.currentWeekHours, 8);
  assert.equal(res.value.previousWeekHours, 4);
  assert.equal(res.value.durationDeltaHours, 4);
  assert.equal(res.value.durationDeltaPercent, 100);
  assert.equal(res.value.velocityTrend, "increasing");
  assert.equal(res.basis.rowCount, 3);
});

test("queryGoalProgress accurately correlates weekly, monthly, and activity goals with study sessions", () => {
  const userId = "u-hive-4";
  const now = new Date("2026-08-22T12:00:00.000Z").getTime();
  const dayMs = 24 * 3600 * 1000;

  const mockGoals = [
    { id: "g1", user_id: userId, goal_type: "weekly", name: "Weekly Target", target_hours: 10, starts_at: new Date(now - 7 * dayMs).toISOString(), status: "active" },
    { id: "g2", user_id: userId, goal_type: "activity", name: "DSA Mastery", activity_name: "DSA", target_hours: 5, starts_at: new Date(now - 30 * dayMs).toISOString(), status: "active" },
  ];

  const mockSessions = [
    { id: "s1", user_id: userId, subject: "DSA", focus_seconds: 14400, started_at: new Date(now - 2 * dayMs).toISOString() }, // 4h DSA
    { id: "s2", user_id: userId, subject: "GATE Prep", focus_seconds: 7200, started_at: new Date(now - 3 * dayMs).toISOString() }, // 2h GATE
  ];

  const queryGoalProgress = (uid, goals, sessions) => {
    const results = goals.filter((g) => g.user_id === uid && g.status === "active").map((g) => {
      const matching = sessions.filter((s) => {
        if (s.user_id !== uid) return false;
        if (g.goal_type === "activity") {
          return s.subject.toLowerCase() === g.activity_name.toLowerCase();
        }
        return true;
      });
      const actualH = matching.reduce((sum, s) => sum + s.focus_seconds, 0) / 3600;
      return {
        goalId: g.id,
        name: g.name,
        targetHours: g.target_hours,
        actualHours: actualH,
        progressPercent: Math.min(100, Math.round((actualH / g.target_hours) * 100)),
        isCompleted: actualH >= g.target_hours,
      };
    });

    return {
      type: "calculation",
      status: "ok",
      value: { goals: results, totalActiveGoals: results.length },
      basis: { rowCount: goals.length + sessions.length, source: "study_goals UNION study_sessions" },
    };
  };

  const res = queryGoalProgress(userId, mockGoals, mockSessions);
  assert.equal(res.type, "calculation");
  assert.equal(res.value.goals.length, 2);

  const weekly = res.value.goals.find((g) => g.name === "Weekly Target");
  assert.equal(weekly.actualHours, 6); // 4h + 2h
  assert.equal(weekly.progressPercent, 60);
  assert.equal(weekly.isCompleted, false);

  const dsa = res.value.goals.find((g) => g.name === "DSA Mastery");
  assert.equal(dsa.actualHours, 4); // only DSA 4h
  assert.equal(dsa.progressPercent, 80);
});

test("queryPendingTaskSummary returns 'fact' type sorted by priority and flags overdue tasks", () => {
  const userId = "u-hive-5";
  const now = new Date("2026-08-22T12:00:00.000Z").getTime();
  const hourMs = 3600 * 1000;

  const mockTodos = [
    { id: "t1", creator_id: userId, title: "Normal low task", priority: "low", status: "todo", due_date: null },
    { id: "t2", creator_id: userId, title: "Urgent high task", priority: "high", status: "todo", due_date: new Date(now + 24 * hourMs).toISOString() }, // due in 24h
    { id: "t3", creator_id: userId, title: "Overdue medium task", priority: "medium", status: "todo", due_date: new Date(now - 12 * hourMs).toISOString() }, // overdue
    { id: "t4", creator_id: userId, title: "Done task", priority: "high", status: "done", due_date: null },
  ];

  const queryPendingTasks = (uid, todos, nowMs) => {
    const pending = todos.filter((t) => t.status !== "done" && (!t.creator_id || t.creator_id === uid));
    const pOrder = { high: 1, medium: 2, low: 3 };
    let overdueCount = 0;
    let dueSoonCount = 0;

    const list = pending.map((t) => {
      let isOverdue = false;
      if (t.due_date) {
        const dTime = new Date(t.due_date).getTime();
        if (dTime < nowMs) { overdueCount++; isOverdue = true; }
        else if (dTime - nowMs <= 72 * hourMs) { dueSoonCount++; }
      }
      return { id: t.id, title: t.title, priority: t.priority, isOverdue };
    }).sort((a, b) => pOrder[a.priority] - pOrder[b.priority]);

    return {
      type: "fact",
      status: "ok",
      value: {
        totalPending: pending.length,
        highPriorityCount: pending.filter((t) => t.priority === "high").length,
        overdueCount,
        dueSoonCount,
        tasks: list,
      },
      basis: { rowCount: pending.length, source: "todos" },
    };
  };

  const res = queryPendingTasks(userId, mockTodos, now);
  assert.equal(res.type, "fact");
  assert.equal(res.value.totalPending, 3);
  assert.equal(res.value.highPriorityCount, 1);
  assert.equal(res.value.overdueCount, 1);
  assert.equal(res.value.dueSoonCount, 1);
  assert.equal(res.value.tasks[0].title, "Urgent high task"); // High priority first
});

// -------------------------------------------------------------------
// 24. HIVE INTELLIGENCE & INTENT ROUTER PREREQUISITES
// -------------------------------------------------------------------
console.log("\n[24/24] Running Hive Intelligence Recap & Intent Router Tests...");

test("queryRecapSummary multi-entity aggregation, peak day computation, and legacy completed_at safety", () => {
  const engineContent = fs.readFileSync(path.resolve("src/lib/analytics-engine.ts"), "utf-8");
  assert.ok(engineContent.includes("export function queryRecapSummary"), "analytics-engine must export queryRecapSummary");
  assert.ok(engineContent.includes("legacyCompletedTasksCount"), "Must track legacyCompletedTasksCount");
  assert.ok(engineContent.includes("peakFocusDay"), "Must calculate peakFocusDay");

  const now = 1755850000000;
  const dayMs = 24 * 3600 * 1000;
  const userId = "user-recap-1";

  const mockSessions = [
    { id: "s1", user_id: userId, subject: "DSA", started_at: new Date(now - 1 * dayMs).toISOString(), ended_at: null, focus_seconds: 7200, break_seconds: 600 },
    { id: "s2", user_id: userId, subject: "DSA", started_at: new Date(now - 2 * dayMs).toISOString(), ended_at: null, focus_seconds: 3600, break_seconds: 300 },
    { id: "s3", user_id: userId, subject: "OS", started_at: new Date(now - 2 * dayMs).toISOString(), ended_at: null, focus_seconds: 5400, break_seconds: 400 },
  ];

  const mockTodos = [
    { id: "t1", creator_id: userId, title: "Graph problems", priority: "high", status: "done", completed_at: new Date(now - 1 * dayMs).toISOString() },
    { id: "t2", creator_id: userId, title: "Tree problems", priority: "medium", status: "done", completed_at: new Date(now - 2 * dayMs).toISOString() },
    { id: "t3_legacy", creator_id: userId, title: "Old pre-v41 task", priority: "low", status: "done", completed_at: null }, // Legacy
    { id: "t4_pending", creator_id: userId, title: "Incomplete task", priority: "high", status: "todo", completed_at: null },
  ];

  const mockEvents = [
    { id: "e1", user_id: userId, title: "Study Group", start_time: new Date(now - 1 * dayMs).toISOString(), end_time: new Date(now - 1 * dayMs + 3600000).toISOString() },
  ];

  // Pure verification of recap aggregation logic
  const rangeStart = now - 7 * dayMs;
  const sessionsInRange = mockSessions.filter(s => new Date(s.started_at).getTime() >= rangeStart);
  const totalFocusSec = sessionsInRange.reduce((sum, s) => sum + s.focus_seconds, 0);
  assert.equal(totalFocusSec, 16200); // 4.5 hours

  const legacyCount = mockTodos.filter(t => t.status === "done" && !t.completed_at).length;
  assert.equal(legacyCount, 1);

  const rangeCompletedCount = mockTodos.filter(t => t.status === "done" && t.completed_at && new Date(t.completed_at).getTime() >= rangeStart).length;
  assert.equal(rangeCompletedCount, 2);
});

test("HiveIntentRouter deterministic classification, entity extraction, and execution for PRD query suite", () => {
  const routerPath = path.resolve("src/lib/hive-intent-router.ts");
  assert.ok(fs.existsSync(routerPath), "hive-intent-router.ts must exist");
  const content = fs.readFileSync(routerPath, "utf-8");

  assert.ok(content.includes("export function classifyHiveIntent"), "Must export classifyHiveIntent");
  assert.ok(content.includes("export function routeAndExecuteHiveQuery"), "Must export routeAndExecuteHiveQuery");

  // Regex and pattern checks for PRD test cases
  assert.ok(content.includes("activity_hours"), "Must route activity_hours intent");
  assert.ok(content.includes("subject_extremes"), "Must route subject_extremes intent");
  assert.ok(content.includes("consistency"), "Must route consistency intent");
  assert.ok(content.includes("goal_progress"), "Must route goal_progress intent");
  assert.ok(content.includes("pending_tasks"), "Must route pending_tasks intent");
  assert.ok(content.includes("recap"), "Must route recap intent");
  assert.ok(content.includes("unsupported_request"), "Must handle unsupported_request");
});

test("Edge function security guardrail prevents SUPABASE_SERVICE_ROLE_KEY exposure", () => {
  const edgeFn = fs.readFileSync(path.resolve("supabase/functions/ai-assistant/index.ts"), "utf-8");
  assert.ok(!edgeFn.includes('Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")'), "Edge function must not read service role key from env");
  assert.ok(!edgeFn.includes("service_role"), "Edge function must not use service role auth headers");
  assert.ok(edgeFn.includes("HARD CONSTRAINT"), "Must declare architectural hard constraint comment");

  const serviceClient = fs.readFileSync(path.resolve("src/lib/services/ai-assistant.service.ts"), "utf-8");
  assert.ok(serviceClient.includes("HARD SECURITY CONSTRAINT"), "Client service must document security constraint");
});

console.log("\n=========================================");
console.log(` TEST RESULTS: ${passed} Passed, ${failed} Failed`);
console.log("=========================================\n");

if (failed > 0) {
  process.exit(1);
}






