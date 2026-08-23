import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Clock, Coffee, Calendar, Sparkles } from "lucide-react";
import { formatHumanDuration, type SessionSummaryData } from "@/lib/live-sessions";

interface SessionSummaryDialogProps {
  summary: SessionSummaryData | null;
  onClose: () => void;
}

export function SessionSummaryDialog({ summary, onClose }: SessionSummaryDialogProps) {
  if (!summary) return null;

  const startTimeStr = formatTime(summary.started_at);
  const endTimeStr = formatTime(summary.ended_at);
  const focusTimeStr = formatHumanDuration(summary.focus_seconds);
  const breakTimeStr = summary.break_seconds > 0 ? formatHumanDuration(summary.break_seconds) : "0m";

  return (
    <Dialog open={Boolean(summary)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-sm sm:max-w-md p-6 bg-card border-border shadow-xl rounded-xl">
        <DialogHeader className="flex flex-col items-center text-center space-y-2 pb-2">
          <div className="w-12 h-12 rounded-full bg-status-studying/15 text-status-studying flex items-center justify-center mb-1">
            <Sparkles className="w-6 h-6" />
          </div>
          <DialogTitle className="text-xl font-bold tracking-tight text-foreground">
            Session Completed
          </DialogTitle>
          <DialogDescription className="text-sm font-medium text-muted-foreground">
            {summary.subject || "Study Session"}
          </DialogDescription>
        </DialogHeader>

        {/* Hero Focus Metric */}
        <div className="bg-muted/50 border border-border/60 rounded-lg p-4 text-center my-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground block mb-1">
            Focus Time
          </span>
          <div className="text-3xl font-bold tracking-tight text-foreground font-mono tabular-nums">
            {focusTimeStr}
          </div>
        </div>

        {/* Breakdown Stats (3 Balanced Cards: Break Time, Started, Ended) */}
        <div className="grid grid-cols-3 gap-2.5 py-1">
          <div className="bg-muted/30 border border-border/40 rounded-lg p-2.5 flex flex-col items-center text-center">
            <div className="w-7 h-7 rounded-md bg-status-break/10 text-status-break flex items-center justify-center mb-1.5 shrink-0">
              <Coffee className="w-3.5 h-3.5" />
            </div>
            <div className="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider">Break</div>
            <div className="text-xs sm:text-sm font-semibold text-foreground font-mono tabular-nums mt-0.5">{breakTimeStr}</div>
          </div>

          <div className="bg-muted/30 border border-border/40 rounded-lg p-2.5 flex flex-col items-center text-center">
            <div className="w-7 h-7 rounded-md bg-secondary text-secondary-foreground flex items-center justify-center mb-1.5 shrink-0">
              <Clock className="w-3.5 h-3.5" />
            </div>
            <div className="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider">Started</div>
            <div className="text-xs sm:text-sm font-semibold text-foreground font-mono tabular-nums mt-0.5">{startTimeStr}</div>
          </div>

          <div className="bg-muted/30 border border-border/40 rounded-lg p-2.5 flex flex-col items-center text-center">
            <div className="w-7 h-7 rounded-md bg-secondary text-secondary-foreground flex items-center justify-center mb-1.5 shrink-0">
              <Calendar className="w-3.5 h-3.5" />
            </div>
            <div className="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider">Ended</div>
            <div className="text-xs sm:text-sm font-semibold text-foreground font-mono tabular-nums mt-0.5">{endTimeStr}</div>
          </div>
        </div>

        {/* Single Action */}
        <div className="pt-3">
          <Button
            onClick={onClose}
            className="w-full h-10 font-semibold text-sm bg-primary text-primary-foreground hover:bg-primary/90 rounded-lg cursor-pointer"
          >
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function formatTime(iso: string): string {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  } catch {
    return "—";
  }
}
