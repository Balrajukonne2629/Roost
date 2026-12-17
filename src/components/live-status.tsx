import { BookOpen, Clock, Coffee, Moon } from "lucide-react";
import { MemberBadge } from "@/components/member-badge";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import type { MemberDisplay } from "@/lib/avatar";
import {
  LIVE_STATE_LABEL,
  formatLiveElapsed,
  resolveLiveState,
  sortLiveStatusRows,
  type LiveStatusRow,
  type ResolvedLiveState,
} from "@/lib/live-status";
import { cn } from "@/lib/utils";

const CHIP_STYLE: Record<ResolvedLiveState, string> = {
  studying: "border-status-studying/40 bg-status-studying/12 text-foreground",
  break: "border-status-break/40 bg-status-break/12 text-foreground",
  away: "border-status-break/35 bg-muted text-foreground",
  offline: "border-border bg-muted text-muted-foreground",
};

const ICON_STYLE: Record<ResolvedLiveState, string> = {
  studying: "text-status-studying",
  break: "text-status-break",
  away: "text-status-break",
  offline: "text-status-offline",
};

const CHIP_ICON: Record<ResolvedLiveState, typeof BookOpen> = {
  studying: BookOpen,
  break: Coffee,
  away: Clock,
  offline: Moon,
};

export function LiveStatusChip({ state }: { state: ResolvedLiveState }) {
  const Icon = CHIP_ICON[state];
  return (
    <Badge
      variant="outline"
      className={cn("inline-flex shrink-0 items-center gap-1.5 text-xs font-medium", CHIP_STYLE[state])}
    >
      <Icon className={cn("size-3.5 shrink-0", ICON_STYLE[state])} aria-hidden="true" />
      <span>{LIVE_STATE_LABEL[state]}</span>
    </Badge>
  );
}

export function LiveStatusRowItem({
  row,
  member,
  isSelf,
  nowMs,
}: {
  row: LiveStatusRow;
  member: MemberDisplay;
  isSelf: boolean;
  nowMs: number;
}) {
  const resolved = resolveLiveState(row, nowMs);
  const showSubject = resolved !== "offline" && Boolean(row.activity_name);
  const elapsed = resolved === "offline" ? null : formatLiveElapsed(row.state_since, nowMs);

  return (
    <div className="flex min-h-11 min-w-0 flex-wrap items-center justify-between gap-2 py-1.5 text-sm">
      <div className="flex min-w-0 items-center gap-2">
        <MemberBadge member={member} suffix={isSelf ? "You" : undefined} />
        <LiveStatusChip state={resolved} />
      </div>
      <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
        {showSubject && (
          <span className="max-w-44 truncate font-medium text-foreground">{row.activity_name}</span>
        )}
        {elapsed && <span className="tabular-nums">{elapsed}</span>}
      </div>
    </div>
  );
}

export function LiveStatusList({
  rows,
  getMember,
  currentUserId,
  nowMs,
  activeOnly = false,
  isLoading = false,
  error = null,
}: {
  rows: readonly LiveStatusRow[];
  getMember: (userId: string) => MemberDisplay;
  currentUserId: string | undefined;
  nowMs: number;
  activeOnly?: boolean;
  isLoading?: boolean;
  error?: Error | null;
}) {
  if (isLoading) {
    return (
      <div className="mt-2 space-y-2" aria-busy="true">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  if (error) {
    return <p className="mt-2 text-sm text-destructive">{error.message}</p>;
  }

  const sorted = sortLiveStatusRows(rows, nowMs).filter((r) =>
    activeOnly ? resolveLiveState(r, nowMs) !== "offline" : true
  );

  if (sorted.length === 0) {
    return <p className="mt-2 text-sm text-muted-foreground">No one is studying right now</p>;
  }

  return (
    <div className="mt-2 divide-y divide-border/60">
      {sorted.map((row) => (
        <LiveStatusRowItem
          key={row.user_id}
          row={row}
          member={getMember(row.user_id)}
          isSelf={row.user_id === currentUserId}
          nowMs={nowMs}
        />
      ))}
    </div>
  );
}
