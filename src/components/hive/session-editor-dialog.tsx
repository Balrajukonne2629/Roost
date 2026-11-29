import { useState, useEffect } from "react";
import { toast } from "sonner";
import { Trash2, AlertCircle, Clock, Calendar } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/lib/auth";
import { studySessionsRepository } from "@/lib/repositories/study-sessions.repository";
import {
  validateManualSessionInput,
  generateDeterministicSessionId,
  MAX_FOCUS_SECONDS,
} from "@/lib/session-lifecycle";

export interface SessionEditorItem {
  id: string;
  subject: string;
  started_at: string;
  ended_at?: string | null;
  focus_seconds?: number;
  break_seconds?: number;
  notes?: string | null;
  edited_at?: string | null;
}

interface SessionEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  session?: SessionEditorItem | null;
  onSuccess?: () => void;
}

function toLocalDatetimeInput(isoString?: string | null): string {
  if (!isoString) return "";
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => n.toString().padStart(2, "0");
  const year = d.getFullYear();
  const month = pad(d.getMonth() + 1);
  const day = pad(d.getDate());
  const hours = pad(d.getHours());
  const minutes = pad(d.getMinutes());
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

export function SessionEditorDialog({
  open,
  onOpenChange,
  session,
  onSuccess,
}: SessionEditorDialogProps) {
  const { user } = useAuth();
  const isEditing = Boolean(session && session.id);

  const [subject, setSubject] = useState("");
  const [startedAt, setStartedAt] = useState("");
  const [endedAt, setEndedAt] = useState("");
  const [breakMinutes, setBreakMinutes] = useState(0);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (session && isEditing) {
      setSubject(session.subject || "");
      setStartedAt(toLocalDatetimeInput(session.started_at));
      const end = session.ended_at
        ? session.ended_at
        : session.started_at && session.focus_seconds
        ? new Date(new Date(session.started_at).getTime() + (session.focus_seconds + (session.break_seconds || 0)) * 1000).toISOString()
        : session.started_at;
      setEndedAt(toLocalDatetimeInput(end));
      setBreakMinutes(session.break_seconds ? Math.floor(session.break_seconds / 60) : 0);
      setNotes(session.notes || "");
    } else {
      const now = new Date();
      const oneHourAgo = new Date(now.getTime() - 3600 * 1000);
      setSubject("");
      setStartedAt(toLocalDatetimeInput(oneHourAgo.toISOString()));
      setEndedAt(toLocalDatetimeInput(now.toISOString()));
      setBreakMinutes(0);
      setNotes("");
    }
  }, [session, isEditing, open]);

  // Derived preview duration
  const startMs = startedAt ? new Date(startedAt).getTime() : 0;
  const endMs = endedAt ? new Date(endedAt).getTime() : 0;
  const breakSec = Math.max(0, (breakMinutes || 0) * 60);
  const elapsedSec = startMs && endMs && endMs > startMs ? Math.floor((endMs - startMs) / 1000) : 0;
  const netFocusSec = elapsedSec - breakSec;
  const exceedsCap = netFocusSec > MAX_FOCUS_SECONDS;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      toast.error("You must be authenticated to save a session");
      return;
    }

    const startIso = new Date(startedAt).toISOString();
    const endIso = new Date(endedAt).toISOString();

    const validation = validateManualSessionInput({
      subject,
      started_at: startIso,
      ended_at: endIso,
      break_seconds: breakSec,
      notes: notes.trim() || null,
    });

    if (!validation.valid) {
      toast.error(validation.error);
      return;
    }

    setSubmitting(true);
    try {
      if (isEditing && session) {
        await studySessionsRepository.update(session.id, {
          subject: subject.trim(),
          started_at: startIso,
          ended_at: endIso,
          focus_seconds: validation.focus_seconds,
          break_seconds: validation.break_seconds,
          notes: notes.trim() || null,
          edited_at: new Date().toISOString(),
        });
        toast.success("Study session updated");
      } else {
        const canonicalId = generateDeterministicSessionId(user.id, startIso);
        await studySessionsRepository.create({
          id: canonicalId,
          user_id: user.id,
          subject: subject.trim(),
          started_at: startIso,
          ended_at: endIso,
          focus_seconds: validation.focus_seconds,
          break_seconds: validation.break_seconds,
          notes: notes.trim() || null,
          session_outcome: "completed",
        });
        toast.success("Study session logged");
      }
      onOpenChange(false);
      onSuccess?.();
    } catch (err: any) {
      console.error("[SessionEditorDialog] Save error:", err);
      toast.error(err?.message || "Failed to save study session");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!session?.id) return;
    setDeleting(true);
    try {
      await studySessionsRepository.delete(session.id);
      toast.success("Study session deleted");
      setDeleteConfirmOpen(false);
      onOpenChange(false);
      onSuccess?.();
    } catch (err: any) {
      console.error("[SessionEditorDialog] Delete error:", err);
      toast.error("Failed to delete study session");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>{isEditing ? "Edit Study Session" : "Log Past Study Session"}</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label htmlFor="session-subject">Subject</Label>
              <Input
                id="session-subject"
                placeholder="e.g. Operating Systems, Machine Learning..."
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="session-start">Start Time</Label>
                <Input
                  id="session-start"
                  type="datetime-local"
                  value={startedAt}
                  onChange={(e) => setStartedAt(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="session-end">End Time</Label>
                <Input
                  id="session-end"
                  type="datetime-local"
                  value={endedAt}
                  onChange={(e) => setEndedAt(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="session-break">Break Duration (minutes)</Label>
              <Input
                id="session-break"
                type="number"
                min="0"
                max="720"
                value={breakMinutes}
                onChange={(e) => setBreakMinutes(Math.max(0, parseInt(e.target.value, 10) || 0))}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="session-notes">Notes (optional)</Label>
              <Textarea
                id="session-notes"
                placeholder="What did you work on or accomplish?"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
              />
            </div>

            {/* Calculated focus summary or validation warning */}
            <div className="rounded-lg p-2.5 bg-muted/40 border border-border text-xs space-y-1">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="flex items-center gap-1.5 font-medium">
                  <Clock className="w-3.5 h-3.5" /> Calculated Focus Time:
                </span>
                <span className="font-mono font-bold text-foreground tabular-nums">
                  {netFocusSec > 0
                    ? `${Math.floor(netFocusSec / 3600)}h ${Math.floor((netFocusSec % 3600) / 60)}m`
                    : "0m"}
                </span>
              </div>

              {exceedsCap && (
                <div className="flex items-start gap-1.5 text-destructive text-[11px] pt-1 font-medium">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    A single study session cannot exceed 6 hours of focus time. Please split your session into multiple entries.
                  </span>
                </div>
              )}
            </div>

            <DialogFooter className="flex items-center justify-between gap-2 pt-2 sm:justify-between">
              {isEditing ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setDeleteConfirmOpen(true)}
                  className="text-destructive hover:text-destructive hover:bg-destructive/10 gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </Button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={submitting || exceedsCap || netFocusSec <= 0}>
                  {submitting ? "Saving..." : isEditing ? "Save Changes" : "Log Session"}
                </Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Alert Dialog */}
      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this study session?</AlertDialogTitle>
            <AlertDialogDescription>
              This action permanently removes this session from your study history, daily goals, and team analytics. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? "Deleting..." : "Delete Permanently"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
