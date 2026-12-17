export type OfflineEntityKind = "session" | "task" | "event";

export interface QueuedMutation<T = Record<string, unknown>> {
  id: string;
  userId: string;
  teamId: string;
  kind: OfflineEntityKind;
  payload: T;
  createdAtMs: number;
  retries: number;
  lastError?: string;
}

export function offlineQueueKey(userId: string, teamId: string): string {
  return `roost_offline_queue:${userId}:${teamId}`;
}

export function enqueueOfflineItem<T>(
  queue: QueuedMutation<T>[],
  item: Omit<QueuedMutation<T>, "retries">
): QueuedMutation<T>[] {
  if (queue.some((q) => q.id === item.id && q.userId === item.userId && q.teamId === item.teamId)) {
    return queue;
  }
  return [...queue, { ...item, retries: 0 }];
}

export async function flushOfflineQueue<T>(
  queue: QueuedMutation<T>[],
  expectedUserId: string,
  expectedTeamId: string,
  send: (item: QueuedMutation<T>) => Promise<void>,
  onError: (item: QueuedMutation<T>, err: unknown) => void = (item, err) =>
    console.error("Offline queue flush failed:", item.id, err)
): Promise<{ remaining: QueuedMutation<T>[]; flushedCount: number }> {
  const remaining: QueuedMutation<T>[] = [];
  let flushedCount = 0;

  for (const item of queue) {
    // Partition guard: never send items belonging to another user or team (B-090, B-091)
    if (item.userId !== expectedUserId || item.teamId !== expectedTeamId) {
      remaining.push(item);
      continue;
    }
    try {
      await send(item);
      flushedCount++;
    } catch (err) {
      onError(item, err);
      remaining.push({
        ...item,
        retries: item.retries + 1,
        lastError: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { remaining, flushedCount };
}
