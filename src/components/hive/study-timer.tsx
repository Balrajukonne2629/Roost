import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { Play, Pause, Square, Coffee, RotateCcw, Wifi } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { formatDuration, statusMeta, useLiveSessions } from "@/lib/live-sessions";
import { toast } from "sonner";
import { getMemberSessionMs, getMemberCurrentTodayHours } from "@/lib/analytics-engine";
import { ActivityPickerDialog } from "./activity-picker-dialog";
import { timerNotificationService } from "@/lib/services/timer-notification.service";
import { notificationService } from "@/lib/services/notification.service";
import { CapacitorTimerNotificationProvider } from "@/lib/services/capacitor-timer-notification.provider";

const suggestions = ["DSA", "Machine Learning", "Operating Systems", "DBMS", "Python", "Aptitude", "GATE", "Research"];

export function StudyTimer() {
  const { members, me, session, updateMine, logStudySession, ready } = useLiveSessions();
  const [subject, setSubject] = useState("");
  const [notes, setNotes] = useState("");
  const [mode, setMode] = useState<"studying" | "coding" | "reading">("studying");
  const [, setTick] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedActivity, setSelectedActivity] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    const i = setInterval(() => setTick((t) => t + 1), 500);
    return () => clearInterval(i);
  }, []);

  const status = me?.status ?? "offline";
  const isRunning = status === "studying" || status === "coding" || status === "reading";
  const isBreak = status === "break";
  const isPaused = status === "paused";
  const isActive = isRunning || isBreak || isPaused;

  // Periodically bump today_hours so team totals reflect ongoing sessions
  useEffect(() => {
    if (!isRunning || !session?.session_start) return;
    const startedAt = new Date(session.session_start).getTime();
    const baseHours = Number(me?.today_hours ?? 0);
    const i = setInterval(() => {
      const elapsedH = (Date.now() - startedAt) / 3600000;
      updateMine({ today_hours: Math.round((baseHours + elapsedH) * 100) / 100 });
    }, 30000);
    return () => clearInterval(i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRunning, session?.session_start, me?.today_hours]);

  // Synchronize persistent notification with study timer state & wire action buttons
  useEffect(() => {
    const provider = timerNotificationService.getProvider();
    if (provider instanceof CapacitorTimerNotificationProvider) {
      provider.setActionHandler((act) => {
        if (act === "pause") pause();
        else if (act === "resume") resume();
        else if (act === "stop") stop();
      });
    }

    if (!isActive || !session?.session_start) {
      timerNotificationService.dismiss();
      return;
    }

    const sessionName = session.subject || subject || "Study Session";
    const startedAt = new Date(session.session_start).getTime();
    const currentElapsed = Math.floor((Date.now() - startedAt) / 1000);

    let timerStatus: "running" | "paused" | "break" = "running";
    if (isPaused) timerStatus = "paused";
    else if (isBreak) timerStatus = "break";

    timerNotificationService.updateSession(timerStatus, sessionName, currentElapsed);

    const interval = setInterval(() => {
      const sec = Math.floor((Date.now() - startedAt) / 1000);
      timerNotificationService.updateSession(timerStatus, sessionName, sec);
    }, 5000);

    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, isRunning, isPaused, isBreak, session?.session_start, session?.subject, subject]);

  const getAccumulatedBreakSeconds = (): number => {
    if (typeof window === "undefined" || !me?.user_id) return 0;
    try {
      const val = localStorage.getItem(`roost_break_sec_${me.user_id}`);
      return val ? parseInt(val, 10) || 0 : 0;
    } catch {
      return 0;
    }
  };

  const setAccumulatedBreakSeconds = (sec: number): void => {
    if (typeof window === "undefined" || !me?.user_id) return;
    try {
      localStorage.setItem(`roost_break_sec_${me.user_id}`, String(sec));
    } catch {}
  };

  const start = async () => {
    if (!subject.trim()) return;
    setAccumulatedBreakSeconds(0);
    await updateMine({
      status: mode,
      subject: subject.trim(),
      session_start: new Date().toISOString(),
      break_start: null,
      notes: notes.trim() || null,
    });
    await timerNotificationService.startSession(subject.trim(), 0);
    toast.success("Session started");
  };

  const handleActivitySelected = async (activity: { id: string; name: string }) => {
    setSelectedActivity(activity);
    setSubject(activity.name);
    setPickerOpen(false);
    setAccumulatedBreakSeconds(0);
    await updateMine({
      status: mode,
      subject: activity.name,
      session_start: new Date().toISOString(),
      break_start: null,
      notes: notes.trim() || null,
    });
    await timerNotificationService.startSession(activity.name, 0);
    toast.success("Session started");
  };

  const pause = async () => {
    await updateMine({
      status: "paused",
      break_start: new Date().toISOString(),
    });
  };

  const startBreak = async () => {
    await updateMine({
      status: "break",
      break_start: new Date().toISOString(),
    });
  };

  const resume = async () => {
    if (session?.break_start) {
      const elapsedBreakSec = Math.floor((Date.now() - new Date(session.break_start).getTime()) / 1000);
      setAccumulatedBreakSeconds(getAccumulatedBreakSeconds() + Math.max(0, elapsedBreakSec));
    }
    await updateMine({ status: mode, break_start: null });
  };

  const stop = async () => {
    console.log("[STUDY_TIMER_TRACE] Step 2: stop() entered", { session, subject, selectedActivity });
    const startedAt = session?.session_start ? new Date(session.session_start).getTime() : null;
    if (startedAt) {
      let finalBreakSec = getAccumulatedBreakSeconds();
      if (session?.break_start) {
        finalBreakSec += Math.floor((Date.now() - new Date(session.break_start).getTime()) / 1000);
      }
      const totalSeconds = Math.floor((Date.now() - startedAt) / 1000);
      const focusSeconds = Math.max(0, totalSeconds - finalBreakSec);
      const focusHours = focusSeconds / 3600;
      const base = Number(me?.today_hours ?? 0);
      console.log("[STUDY_TIMER_TRACE] Step 3: Session duration calculated", {
        startedAt: new Date(startedAt).toISOString(),
        totalSeconds,
        finalBreakSec,
        focusSeconds,
        focusHours,
        baseTodayHours: base,
      });
      await updateMine({
        status: "online",
        subject: "—",
        session_start: null,
        break_start: null,
        today_hours: Number((base + focusHours).toFixed(4)),
        notes: null,
      });
      await logStudySession({
        subject: session?.subject ?? subject,
        started_at: new Date(startedAt).toISOString(),
        ended_at: new Date().toISOString(),
        focus_seconds: focusSeconds,
        break_seconds: finalBreakSec,
        notes: notes.trim() || null,
        activity_id: selectedActivity?.id ?? null,
      });
      await timerNotificationService.completeSession(session?.subject ?? subject ?? "Study Session", focusSeconds);

      // Dispatch Study Completed Event Notification (stored in DB/Cache & sent to Notification Center / Tray)
      const finishedSubject = session?.subject ?? subject ?? "Study Session";
      const focusMins = Math.round(focusSeconds / 60);
      if (me?.user_id) {
        notificationService.dispatchNotification({
          type: "study_completed",
          title: "Study Session Completed 🎉",
          description: `You completed ${focusMins}m of focus on ${finishedSubject}.`,
          user_id: me.user_id,
          entity_type: "study_goal",
        });
      }

      toast.success(`Logged ${(focusHours).toFixed(2)}h of focus`);
    } else {
      console.warn("[STUDY_TIMER_TRACE] Step 2b: stop() called with null session_start", { session });
      await updateMine({ status: "online", subject: "—", session_start: null, break_start: null });
      await timerNotificationService.dismiss();
    }
    setSubject("");
    setNotes("");
    setSelectedActivity(null);
    setAccumulatedBreakSeconds(0);
  };

  const now = Date.now();
  const totalElapsedMs = session?.session_start ? Math.max(0, now - new Date(session.session_start).getTime()) : 0;
  const currentBreakMs = session?.break_start ? Math.max(0, now - new Date(session.break_start).getTime()) : 0;
  const accumulatedBreakMs = getAccumulatedBreakSeconds() * 1000;
  const netFocusMs = Math.max(0, totalElapsedMs - accumulatedBreakMs - (isBreak || isPaused ? currentBreakMs : 0));

  return (
    <div className="p-4 lg:p-6 space-y-5 max-w-[1400px]">
      <ActivityPickerDialog
        open={pickerOpen}
        onSelect={handleActivitySelected}
        onCancel={() => setPickerOpen(false)}
      />
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            Focus <Wifi className={cn("w-3 h-3", ready ? "text-status-studying" : "text-muted-foreground")} />
            <span className="text-muted-foreground/70">{ready ? "Live" : "Connecting…"}</span>
          </div>
          <h1 className="text-lg font-semibold tracking-tight mt-0.5">Study timer</h1>
        </div>
      </div>

      <div className="hive-card p-6">
        {!isActive ? (
          <div className="space-y-4 max-w-xl">
            <div>
              <label className="text-[12px] font-medium">What are you studying?</label>
              <Input
                autoFocus
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g. DSA — Segment Trees"
                className="h-9 text-[13px] mt-1.5"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {suggestions.map((s) => (
                <button
                  key={s}
                  onClick={() => setSubject(s)}
                  className="text-[11.5px] px-2 py-1 rounded-md border bg-muted/40 hover:bg-muted transition-colors"
                >{s}</button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11.5px] text-muted-foreground">Mode:</span>
              {(["studying", "coding", "reading"] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  className={cn("text-[11.5px] px-2 py-1 rounded-md border transition-colors capitalize",
                    mode === m ? "bg-primary/10 border-primary/30 text-primary" : "bg-muted/40 hover:bg-muted")}
                >{statusMeta[m].icon} {m}</button>
              ))}
            </div>
            <div>
              <label className="text-[12px] font-medium">Notes (optional)</label>
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What are you covering?" className="text-[13px] min-h-[56px] mt-1.5" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={start} disabled={!subject.trim()} size="sm" className="gap-1.5">
                <Play className="w-3.5 h-3.5" /> Start session
              </Button>
              <Button onClick={() => setPickerOpen(true)} variant="outline" size="sm" className="gap-1.5">
                Choose saved activity…
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex items-baseline justify-between">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  {isBreak ? "On break" : isPaused ? "Paused" : statusMeta[status]?.label ?? "Studying"}
                </div>
                <div className="text-[14px] font-medium mt-0.5">{session?.subject}</div>
                {selectedActivity && (
                  <div className="text-[11px] text-muted-foreground mt-0.5">{selectedActivity.name}</div>
                )}
              </div>
              {(isBreak || isPaused) && <div className="text-[11px] text-muted-foreground">{isBreak ? "Break" : "Paused"} {formatDuration(currentBreakMs)}</div>}
            </div>

            <motion.div
              key={status}
              initial={{ opacity: 0.6 }}
              animate={{ opacity: 1 }}
              className="font-mono text-6xl md:text-7xl tabular-nums font-semibold tracking-tight"
            >
              {formatDuration(isBreak || isPaused ? currentBreakMs : netFocusMs)}
            </motion.div>

            <div className="flex flex-wrap gap-2">
              {isRunning && (
                <>
                  <Button size="sm" variant="secondary" onClick={pause} className="gap-1.5"><Pause className="w-3.5 h-3.5" /> Pause</Button>
                  <Button size="sm" variant="secondary" onClick={startBreak} className="gap-1.5"><Coffee className="w-3.5 h-3.5" /> Start break</Button>
                </>
              )}
              {isPaused && (
                <Button size="sm" onClick={resume} className="gap-1.5"><RotateCcw className="w-3.5 h-3.5" /> Resume</Button>
              )}
              {isBreak && (
                <Button size="sm" onClick={resume} className="gap-1.5"><RotateCcw className="w-3.5 h-3.5" /> Resume</Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  console.log("[STUDY_TIMER_TRACE] Step 1: Stop button pressed");
                  stop();
                }}
                className="gap-1.5 text-destructive hover:text-destructive"
              >
                <Square className="w-3.5 h-3.5" /> Stop
              </Button>
            </div>
          </div>
        )}
      </div>

      <div>
        <div className="text-[12px] uppercase tracking-wider text-muted-foreground mb-2">Who's studying now · live</div>
        {members.length === 0 ? (
          <div className="hive-card p-4 text-[12.5px] text-muted-foreground text-center">No members yet.</div>
        ) : (
          <div className="hive-card divide-y">
            {members.map((m) => {
              const meta = statusMeta[m.status];
              const isSessionActive = m.status === "studying" || m.status === "coding" || m.status === "reading" || m.status === "break" || m.status === "paused";
              
              const mSessionMs = getMemberSessionMs(m, now, me?.user_id || "", session?.break_start);
              const mSessionHours = getMemberCurrentTodayHours(m, now, me?.user_id || "");

              return (
                <div key={m.user_id} className="flex items-center gap-3 px-3 py-2.5">
                  <Avatar className="w-7 h-7">
                    {m.avatar_url && <AvatarImage src={m.avatar_url} alt={m.name} />}
                    <AvatarFallback className="text-[10px]" style={{ backgroundColor: m.color + "22", color: m.color }}>{m.initials}</AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <div className="text-[13px] font-medium truncate">{m.name}{m.user_id === me?.user_id && <span className="text-muted-foreground font-normal"> · you</span>}</div>
                    <div className="text-[11px] text-muted-foreground truncate flex items-center gap-1.5">
                      <span className={cn("w-1.5 h-1.5 rounded-full", meta.dot)} />
                      {meta.label}{m.status !== "offline" && m.status !== "online" && ` · ${m.subject}`}
                    </div>
                  </div>
                  <div className="font-mono text-[12px] text-muted-foreground tabular-nums w-16 sm:w-20 text-right shrink-0">
                    {isSessionActive && m.session_start ? formatDuration(mSessionMs) : "—"}
                  </div>
                  <div className="hidden sm:block text-[12px] text-muted-foreground tabular-nums w-16 text-right shrink-0">{mSessionHours.toFixed(1)}h</div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
