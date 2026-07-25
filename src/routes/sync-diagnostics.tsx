import { createFileRoute } from "@tanstack/react-router";
import { useSyncCenter, syncQueueManager } from "@/lib/offline";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Activity, ShieldAlert, CheckCircle2, XCircle, Clock, Zap, Layers, RefreshCw, RotateCw
} from "lucide-react";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/sync-diagnostics")({
  head: () => ({
    meta: [
      { title: "Sync Diagnostics · Roost" },
      { name: "description", content: "Conflict resolution logs, sync performance metrics, and detailed diagnostics." },
    ],
  }),
  component: SyncDiagnosticsPage,
});

function formatTime(iso: string | null): string {
  if (!iso || iso === "N/A") return "—";
  try {
    const d = new Date(iso);
    return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
  } catch {
    return iso;
  }
}

const ENTITY_LABELS: Record<string, string> = {
  study_session: "Study Session",
  task: "Task (Todo)",
  calendar_event: "Calendar Event",
  vault_resource: "Vault Resource",
  vault_item: "Vault Resource",
};

function getEntityLabel(entity: string): string {
  return ENTITY_LABELS[entity] ?? entity;
}

function SyncDiagnosticsPage() {
  const {
    isOnline,
    isSyncing,
    pendingCount,
    totalSyncOperations,
    successfulOperations,
    failedOperations,
    conflictsDetected,
    averageSyncDuration,
    lastSyncDuration,
    processedItems,
    totalItems,
    successfulItems,
    failedItems,
    syncNow,
    getHistory,
    getConflictLog,
  } = useSyncCenter();

  const history = getHistory();
  const conflictLog = getConflictLog();

  const successRate = totalSyncOperations > 0 ? Math.round((successfulOperations / totalSyncOperations) * 100) : 100;
  const failureRate = totalSyncOperations > 0 ? Math.round((failedOperations / totalSyncOperations) * 100) : 0;

  return (
    <div className="p-4 lg:p-6 max-w-[1400px] mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Diagnostics & Reliability</div>
          <h1 className="text-lg font-semibold tracking-tight mt-0.5">Sync Diagnostics</h1>
        </div>

        <Button
          size="sm"
          onClick={syncNow}
          disabled={isSyncing || !isOnline}
          className="h-8 text-[12px] gap-1.5 self-start sm:self-auto"
        >
          <RotateCw className={cn("w-3.5 h-3.5", isSyncing && "animate-spin")} />
          <span>{isSyncing ? "Syncing..." : "Run Diagnostics Sync"}</span>
        </Button>
      </div>

      {/* 1. Overview Section */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="hive-card p-4">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Total Operations</div>
          <div className="text-2xl font-semibold tracking-tight mt-1">{totalSyncOperations}</div>
        </div>

        <div className="hive-card p-4">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Success Rate</div>
          <div className="text-2xl font-semibold tracking-tight mt-1 text-emerald-600 dark:text-emerald-400">
            {successRate}%
          </div>
        </div>

        <div className="hive-card p-4">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Failure Rate</div>
          <div className={cn("text-2xl font-semibold tracking-tight mt-1", failureRate > 0 && "text-rose-600 dark:text-rose-400")}>
            {failureRate}%
          </div>
        </div>

        <div className="hive-card p-4">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Conflicts Detected</div>
          <div className={cn("text-2xl font-semibold tracking-tight mt-1", conflictsDetected > 0 && "text-amber-600 dark:text-amber-400")}>
            {conflictsDetected}
          </div>
        </div>

        <div className="hive-card p-4 col-span-2 sm:col-span-1">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Avg Sync Duration</div>
          <div className="text-2xl font-semibold tracking-tight mt-1">{averageSyncDuration} ms</div>
        </div>
      </div>

      {/* 2. Performance Section */}
      <div className="hive-card p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-border/60 pb-2.5">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-muted-foreground" />
            <span className="text-[13px] font-medium">Sync Performance & Queue Stats</span>
          </div>
          <Badge variant="outline" className="text-[10.5px]">
            Engine Status: {isSyncing ? "Active" : "Idle"}
          </Badge>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3 rounded-lg bg-muted/30">
            <div className="text-[10px] uppercase text-muted-foreground">Last Run Duration</div>
            <div className="text-lg font-semibold mt-0.5">{lastSyncDuration} ms</div>
          </div>

          <div className="p-3 rounded-lg bg-muted/30">
            <div className="text-[10px] uppercase text-muted-foreground">Current Batch Total</div>
            <div className="text-lg font-semibold mt-0.5">{totalItems} items</div>
          </div>

          <div className="p-3 rounded-lg bg-muted/30">
            <div className="text-[10px] uppercase text-muted-foreground">Batch Processed</div>
            <div className="text-lg font-semibold mt-0.5">{processedItems} items</div>
          </div>

          <div className="p-3 rounded-lg bg-muted/30">
            <div className="text-[10px] uppercase text-muted-foreground">Active Pending Queue</div>
            <div className="text-lg font-semibold mt-0.5">{pendingCount} items</div>
          </div>
        </div>
      </div>

      {/* 3. Conflict Log Section */}
      <div className="hive-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-500" />
            <span className="text-[13px] font-medium">Conflict Resolution Log (Most Recent 50)</span>
          </div>
          <Badge variant="outline" className="text-[10.5px]">
            {conflictLog.length} log{conflictLog.length !== 1 ? "s" : ""}
          </Badge>
        </div>

        {conflictLog.length === 0 ? (
          <div className="py-8 text-center rounded-md border border-dashed bg-muted/30 p-4 text-[12.5px] text-muted-foreground">
            <CheckCircle2 className="w-5 h-5 mx-auto mb-1.5 text-emerald-500/80" />
            No conflicts detected. All local and remote timestamps align!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[12px]">
              <thead>
                <tr className="border-b border-border text-left">
                  <th className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium pb-2 pr-3">Time</th>
                  <th className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium pb-2 pr-3">Entity</th>
                  <th className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium pb-2 pr-3">Resolution Strategy</th>
                  <th className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium pb-2 pr-3">Local Timestamp</th>
                  <th className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium pb-2">Remote Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {conflictLog.slice().reverse().map((entry) => (
                  <tr key={entry.id}>
                    <td className="py-2 pr-3 tabular-nums text-muted-foreground whitespace-nowrap">
                      {formatTime(entry.detectionTime)}
                    </td>
                    <td className="py-2 pr-3 font-medium whitespace-nowrap">
                      {getEntityLabel(entry.entityType)}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      <Badge variant="secondary" className="text-[10px] font-normal bg-amber-500/10 text-amber-600 border-amber-500/20">
                        {entry.resolutionApplied}
                      </Badge>
                    </td>
                    <td className="py-2 pr-3 tabular-nums text-muted-foreground whitespace-nowrap">
                      {formatTime(entry.localTimestamp)}
                    </td>
                    <td className="py-2 tabular-nums text-muted-foreground whitespace-nowrap">
                      {formatTime(entry.remoteTimestamp)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 4. Operations History Section */}
      <div className="hive-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-muted-foreground" />
            <span className="text-[13px] font-medium">Sync Operation History (Last 50)</span>
          </div>
          <Badge variant="outline" className="text-[10.5px]">
            {history.length} operations
          </Badge>
        </div>

        {history.length === 0 ? (
          <div className="py-8 text-center rounded-md border border-dashed bg-muted/30 p-4 text-[12.5px] text-muted-foreground">
            No sync operations recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[12px]">
              <thead>
                <tr className="border-b border-border text-left">
                  <th className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium pb-2 pr-4">Time</th>
                  <th className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium pb-2 pr-4">Entity</th>
                  <th className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium pb-2 pr-4">Operation</th>
                  <th className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium pb-2 pr-4">Duration</th>
                  <th className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium pb-2">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {history.slice().reverse().map((evt) => (
                  <tr key={evt.id}>
                    <td className="py-2 pr-4 tabular-nums text-muted-foreground whitespace-nowrap">
                      {formatTime(evt.timestamp)}
                    </td>
                    <td className="py-2 pr-4 font-medium whitespace-nowrap">
                      {getEntityLabel(evt.entity)}
                    </td>
                    <td className="py-2 pr-4 whitespace-nowrap">
                      <span className="uppercase text-[10px] font-semibold text-muted-foreground">
                        {evt.operation}
                      </span>
                    </td>
                    <td className="py-2 pr-4 tabular-nums text-muted-foreground whitespace-nowrap">
                      {evt.durationMs !== undefined ? `${evt.durationMs} ms` : "—"}
                    </td>
                    <td className="py-2 whitespace-nowrap">
                      {evt.result === "success" ? (
                        <Badge variant="secondary" className="gap-1 text-[9.5px] px-1.5 py-0 bg-emerald-500/10 text-emerald-600 border-emerald-500/20 font-medium">
                          <CheckCircle2 className="w-2.5 h-2.5" /> Success
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="gap-1 text-[9.5px] px-1.5 py-0 bg-rose-500/10 text-rose-600 border-rose-500/20 font-medium">
                          <XCircle className="w-2.5 h-2.5" /> Failed
                        </Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
