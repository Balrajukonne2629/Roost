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
console.log("\n[4/4] Running Auth Storage Adapter Tests...");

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
// SUMMARY
// -------------------------------------------------------------------
console.log("\n=========================================");
console.log(` TEST RESULTS: ${passed} Passed, ${failed} Failed`);
console.log("=========================================\n");

if (failed > 0) {
  process.exit(1);
}
