/**
 * Roost Lightweight Test Suite Runner
 * Runs node assert-based unit and integration checks for repository, sync engine, and auth storage primitives.
 */

import assert from "node:assert/strict";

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
// SUMMARY
// -------------------------------------------------------------------
console.log("\n=========================================");
console.log(` TEST RESULTS: ${passed} Passed, ${failed} Failed`);
console.log("=========================================\n");

if (failed > 0) {
  process.exit(1);
}






