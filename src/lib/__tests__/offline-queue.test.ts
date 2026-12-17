import { describe, expect, it } from "vitest";
import { enqueueOfflineItem, flushOfflineQueue, offlineQueueKey } from "../offline-queue";

describe("M8 offline-queue (R-OFF-01..02)", () => {
  it("partitions keys by userId and teamId and skips foreign items on flush", async () => {
    expect(offlineQueueKey("u1", "t1")).not.toBe(offlineQueueKey("u1", "t2"));

    let q = enqueueOfflineItem<Record<string, unknown>>([], {
      id: "s1",
      userId: "u1",
      teamId: "t1",
      kind: "session",
      payload: { subject: "DBMS" },
      createdAtMs: 1000,
    });
    q = enqueueOfflineItem(q, {
      id: "s2",
      userId: "u1",
      teamId: "t2",
      kind: "task",
      payload: { title: "Other team" },
      createdAtMs: 1001,
    });

    const sent: string[] = [];
    const res = await flushOfflineQueue(q, "u1", "t1", async (item) => {
      sent.push(item.id);
    });
    expect(sent).toEqual(["s1"]);
    expect(res.flushedCount).toBe(1);
    expect(res.remaining.map((r) => r.id)).toEqual(["s2"]);
  });

  it("logs errors and keeps failed items with incremented retry count", async () => {
    const q = enqueueOfflineItem([], {
      id: "s1",
      userId: "u1",
      teamId: "t1",
      kind: "session",
      payload: {},
      createdAtMs: 1000,
    });
    const errors: string[] = [];
    const res = await flushOfflineQueue(
      q,
      "u1",
      "t1",
      async () => {
        throw new Error("network down");
      },
      (_item, err) => errors.push((err as Error).message)
    );
    expect(errors).toEqual(["network down"]);
    expect(res.flushedCount).toBe(0);
    expect(res.remaining[0]?.retries).toBe(1);
    expect(res.remaining[0]?.lastError).toBe("network down");
  });
});
