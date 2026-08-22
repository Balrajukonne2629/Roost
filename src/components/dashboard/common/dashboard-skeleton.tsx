import { cn } from "@/lib/utils";

interface SkeletonProps {
  className?: string;
}

export function DashboardSkeletonItem({ className }: SkeletonProps) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-xl bg-muted/60 dark:bg-muted/40",
        className
      )}
    />
  );
}

export function DashboardCardSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="space-y-3 py-1">
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-muted/20">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <DashboardSkeletonItem className="w-4 h-4 rounded-md shrink-0" />
            <DashboardSkeletonItem className="h-3.5 w-3/4 rounded-md" />
          </div>
          <DashboardSkeletonItem className="h-3 w-16 rounded-md shrink-0" />
        </div>
      ))}
    </div>
  );
}
