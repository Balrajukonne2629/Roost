import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface DashboardErrorStateProps {
  message?: string;
  onRetry?: () => void;
}

export function DashboardErrorState({
  message = "Unable to load data. Showing offline cache if available.",
  onRetry,
}: DashboardErrorStateProps) {
  return (
    <div className="py-6 px-4 rounded-xl border border-destructive/20 bg-destructive/5 flex flex-col items-center justify-center text-center space-y-2.5">
      <div className="w-8 h-8 rounded-full bg-destructive/15 text-destructive grid place-items-center shrink-0">
        <AlertCircle className="w-4 h-4" />
      </div>
      <div className="space-y-0.5 max-w-sm">
        <p className="text-xs font-semibold text-foreground">Sync Paused</p>
        <p className="text-[11px] text-muted-foreground">{message}</p>
      </div>
      {onRetry && (
        <Button
          onClick={onRetry}
          variant="outline"
          size="sm"
          className="h-7 px-3 text-[11px] gap-1.5 mt-1 border-destructive/30 hover:bg-destructive/10 text-foreground cursor-pointer"
        >
          <RefreshCw className="w-3 h-3" />
          <span>Retry</span>
        </Button>
      )}
    </div>
  );
}
