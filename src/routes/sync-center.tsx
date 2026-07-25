import { createFileRoute } from "@tanstack/react-router";
import { useSyncCenter, syncQueueManager, type SyncQueueItem } from "@/lib/offline";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "@/components/ui/accordion";
import {
  RotateCw, RefreshCw, Trash2, Wifi, WifiOff, CheckCircle2, XCircle,
  Clock, Layers, Activity, Calendar, CheckSquare, BookOpen, AlertCircle
} from "lucide-react";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/sync-center")({
  head: () => ({
    meta: [
      { title: "Sync Center · Roost" },
      { name: "description", content: "Monitor offline sync queue, network status, and sync history." },
    ],
  }),
  component: SyncCenterPage,
});

// ─── Helpers & Metadata ──────────────────────────────────────────────────────

const ENTITY_META: Record<string, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  study_session: { label: "Study Sessions", icon: Activity },
  task:          { label: "Tasks (Todos)",   icon: CheckSquare },
  calendar_event: { label: "Calendar",       icon: Calendar },
  vault_resource: { label: "Vault Resources",icon: BookOpen },
  vault_item:    { label: "Vault Resources",icon: BookOpen },
};

function getEntityLabel(entity: string): string {
  return ENTITY_META[entity]?.label ?? entity;
}

function getEntityIcon(entity: string) {
  return ENTITY_META[entity]?.icon ?? Layers;
}

function formatTime(iso: string | null): string {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
  } catch {
    return iso;
  }
}

// ─── Page Component ──────────────────────────────────────────────────────────

function SyncCenterPage() {
  const {
    isOnline,
    isSyncing,
    pendingCount,
    pendingByEntity,
    lastSyncTime,
    failedCount,
    syncProgress,
    currentEntityBeingSynced,
    processedItems,
    totalItems,
    syncNow,
    retryFailed,
    clearCompleted,
    getHistory,
  } = useSyncCenter();

  const history = getHistory();
  const pendingItems = syncQueueManager.getPendingItems();

  // Group pending items by entity type
  const groupedPending: Record<string, SyncQueueItem[]> = {};
  for (const item of pendingItems) {
    if (!groupedPending[item.entityType]) {
      groupedPending[item.entityType] = [];
    }
    groupedPending[item.entityType].push(item);
  }

  const entityKeys = Object.keys(groupedPending);

  return (
    <div className="p-4 lg:p-6 max-w-[1400px] mx-auto space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">System</div>
          <h1 className="text-lg font-semibold tracking-tight mt-0.5">Sync Center</h1>
        </div>

        {/* Action Controls */}
        <div className="flex items-center flex-wrap gap-2">
          <Button
            size="sm"
            onClick={syncNow}
            disabled={isSyncing || !isOnline}
            className="h-8 text-[12px] gap-1.5"
          >
            <RotateCw className={cn("w-3.5 h-3.5", isSyncing && "animate-spin")} />
            <span>{isSyncing ? "Syncing..." : "Sync Now"}</span>
          </Button>

          <Button
            size="sm"
            variant="outline"
            onClick={retryFailed}
            disabled={isSyncing || !isOnline || failedCount === 0}
            className="h-8 text-[12px] gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry Failed</span>
          </Button>

          <Button
            size="sm"
            variant="ghost"
            onClick={clearCompleted}
            disabled={isSyncing}
            className="h-8 text-[12px] gap-1.5 text-muted-foreground hover:text-foreground"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear Completed</span>
          </Button>
        </div>
      </div>

      {/* Top Overview Card */}
      <div className="hive-card p-4 space-y-4">
        {/* Status badges header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
          <div className="flex items-center gap-2">
            {isOnline ? (
              <Badge variant="secondary" className="gap-1.5 text-[11px] bg-emerald-500/10 text-emerald-600 border-emerald-500/20 font-medium">
                <Wifi className="w-3 h-3" /> Online
              </Badge>
            ) : (
              <Badge variant="secondary" className="gap-1.5 text-[11px] bg-amber-500/10 text-amber-600 border-amber-500/20 font-medium">
                <WifiOff className="w-3 h-3" /> Offline Mode
              </Badge>
            )}

            {isSyncing ? (
              <Badge variant="secondary" className="gap-1.5 text-[11px] bg-blue-500/10 text-blue-600 border-blue-500/20 animate-pulse font-medium">
                <RotateCw className="w-3 h-3 animate-spin" /> Syncing in progress...
              </Badge>
            ) : (
              <Badge variant="outline" className="text-[11px] font-normal text-muted-foreground">
                Sync Engine Idle
              </Badge>
            )}
          </div>

          <div className="text-[11.5px] text-muted-foreground flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            <span>Last Sync: {formatTime(lastSyncTime)}</span>
          </div>
        </div>

        {/* Metrics Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="hive-card p-3 bg-muted/30">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Pending Queue</div>
            <div className="text-xl font-semibold tracking-tight mt-0.5">{pendingCount}</div>
          </div>

          <div className="hive-card p-3 bg-muted/30">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Failed Operations</div>
            <div className={cn("text-xl font-semibold tracking-tight mt-0.5", failedCount > 0 && "text-destructive")}>
              {failedCount}
            </div>
          </div>

          <div className="hive-card p-3 bg-muted/30">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Active Entity</div>
            <div className="text-[13px] font-semibold tracking-tight mt-1 truncate">
              {currentEntityBeingSynced ? getEntityLabel(currentEntityBeingSynced) : "None"}
            </div>
          </div>

          <div className="hive-card p-3 bg-muted/30">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Items Processed</div>
            <div className="text-xl font-semibold tracking-tight mt-0.5">
              {processedItems} / {totalItems}
            </div>
          </div>
        </div>

        {/* Overall Progress Bar */}
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span>Sync Progress</span>
            <span className="tabular-nums font-medium text-foreground">{syncProgress}%</span>
          </div>
          <Progress value={syncProgress} className="h-2" />
        </div>
      </div>

      {/* Pending Queue Section */}
      <div className="hive-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-muted-foreground" />
            <span className="text-[13px] font-medium">Pending Queue</span>
          </div>
          <Badge variant="outline" className="text-[10.5px]">
            {pendingCount} item{pendingCount !== 1 ? "s" : ""}
          </Badge>
        </div>

        {pendingCount === 0 ? (
          <div className="py-8 text-center rounded-md border border-dashed bg-muted/30 p-4 text-[12.5px] text-muted-foreground">
            <CheckCircle2 className="w-5 h-5 mx-auto mb-1.5 text-emerald-500/80" />
            No pending items in sync queue. All operations are up to date!
          </div>
        ) : (
          <Accordion type="multiple" defaultValue={entityKeys} className="w-full space-y-2">
            {entityKeys.map((entity) => {
              const Icon = getEntityIcon(entity);
              const items = groupedPending[entity];

              return (
                <AccordionItem key={entity} value={entity} className="hive-card px-3 py-1 border rounded-lg">
                  <AccordionTrigger className="hover:no-underline py-2 text-[12.5px]">
                    <div className="flex items-center gap-2">
                      <Icon className="w-4 h-4 text-muted-foreground" />
                      <span className="font-medium">{getEntityLabel(entity)}</span>
                      <Badge variant="secondary" className="text-[9.5px] px-1.5 py-0 font-normal">
                        {items.length}
                      </Badge>
                    </div>
                  </AccordionTrigger>
                  <AccordionContent className="pt-1 pb-2">
                    <div className="divide-y divide-border/60 rounded-md border bg-background/50 overflow-hidden">
                      {items.map((item) => (
                        <div key={item.id} className="flex items-center justify-between p-2 text-[11.5px] gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-[9.5px] uppercase font-semibold px-1.5 py-0",
                                item.operation === "create" && "border-emerald-500/30 text-emerald-600 bg-emerald-500/10",
                                item.operation === "update" && "border-blue-500/30 text-blue-600 bg-blue-500/10",
                                item.operation === "delete" && "border-rose-500/30 text-rose-600 bg-rose-500/10"
                              )}
                            >
                              {item.operation}
                            </Badge>
                            <span className="text-muted-foreground truncate">{formatTime(item.createdAt)}</span>
                          </div>

                          <div>
                            {isSyncing && currentEntityBeingSynced === item.entityType ? (
                              <span className="text-[10.5px] text-blue-500 font-medium">Syncing...</span>
                            ) : (
                              <span className="text-[10.5px] text-muted-foreground">Pending</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </AccordionContent>
                </AccordionItem>
              );
            })}
          </Accordion>
        )}
      </div>

      {/* Sync History Section */}
      <div className="hive-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-muted-foreground" />
            <span className="text-[13px] font-medium">Sync History (Last 20 Events)</span>
          </div>
          <Badge variant="outline" className="text-[10.5px]">
            {history.length} log{history.length !== 1 ? "s" : ""}
          </Badge>
        </div>

        {history.length === 0 ? (
          <div className="py-8 text-center rounded-md border border-dashed bg-muted/30 p-4 text-[12.5px] text-muted-foreground">
            No sync events recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[12px]">
              <thead>
                <tr className="border-b border-border text-left">
                  <th className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium pb-2 pr-4">Time</th>
                  <th className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium pb-2 pr-4">Entity</th>
                  <th className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium pb-2 pr-4">Operation</th>
                  <th className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium pb-2 pr-4">Result</th>
                  <th className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium pb-2">Error / Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {history.slice().reverse().map((evt) => (
                  <tr key={evt.id} className="group">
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
                    <td className="py-2 pr-4 whitespace-nowrap">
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
                    <td className="py-2 text-muted-foreground truncate max-w-xs">
                      {evt.errorMessage ? (
                        <span className="text-destructive text-[11px] flex items-center gap-1">
                          <AlertCircle className="w-3 h-3 shrink-0" /> {evt.errorMessage}
                        </span>
                      ) : (
                        "—"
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
