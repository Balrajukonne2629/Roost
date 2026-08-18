import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Play, Pause, Square, Coffee, RotateCcw, Wifi, Target, Clock, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { formatDuration, statusMeta, useLiveSessions } from "@/lib/live-sessions";
import { toast } from "sonner";
import { getMemberSessionMs, getMemberCurrentTodayHours } from "@/lib/analytics-engine";
import { ActivityPickerDialog } from "./activity-picker-dialog";
import { timerNotificationService } from "@/lib/services/timer-notification.service";
import { notificationService } from "@/lib/services/notification.service";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { platformNotificationScheduler } from "@/lib/services/platform-notification-scheduler";

const suggestions = ["DSA", "Machine Learning", "Operating Systems", "DBMS", "Python", "Aptitude", "GATE", "Research"];

const CHECKPOINT_PRESETS = [
  { label: "None", seconds: 0 },
  { label: "30m", seconds: 1800 },
  { label: "1h", seconds: 3600 },
  { label: "90m", seconds: 5400 },
  { label: "2h", seconds: 7200 },
];

function getCheckpointNotifId(userId?: string | null, sessionStart?: string | null): number {
  if (!userId || !sessionStart) return 9999;
  const str = `checkpoint_${userId}_${sessionStart}`;
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash) % 2147483647;
}

function formatCheckpointLabel(seconds: number): string {
  if (!seconds || seconds <= 0) return "None";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function StudyTimer() {
  const { members, me, session, updateMine, logStudySession, ready } = useLiveSessions();
  const [subject, setSubject] = useState("");
  const [notes, setNotes] = useState("");
  const [, setTick] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedActivity, setSelectedActivity] = useState<{ id: string; name: string } | null>(null);

  // Checkpoint State
  const [checkpointSeconds, setCheckpointSeconds] = useState<number>(0);
  const [checkpointFired, setCheckpointFired] = useState<boolean>(false);
  const [customDialogOpen, setCustomDialogOpen] = useState<boolean>(false);
  const [customHours, setCustomHours] = useState<string>("2");
  const [customMinutes, setCustomMinutes] = useState<string>("30");

  useEffect(() => {
    const i = setInterval(() => setTick((t) => t + 1), 500);
    return () => clearInterval(i);
  }, []);

  // Restore stored checkpoint configuration for active user session
  useEffect(() => {
    if (!me?.user_id || !session?.session_start) {
      setCheckpointSeconds(0);
      setCheckpointFired(false);
      return;
    }
    try {
      const sessionKey = `roost_checkpoint_${me.user_id}_${session.session_start}`;
      const storedSec = localStorage.getItem(`${sessionKey}_sec`);
      const storedFired = localStorage.getItem(`${sessionKey}_fired`);
      if (storedSec) {
        setCheckpointSeconds(parseInt(storedSec, 10) || 0);
      } else {
        // Fallback to active user session preference if stored before session start
        const userSec = localStorage.getItem(`roost_checkpoint_sec_${me.user_id}`);
        if (userSec) setCheckpointSeconds(parseInt(userSec, 10) || 0);
      }
      if (storedFired === "1") {
        setCheckpointFired(true);
      }
    } catch {}
  }, [me?.user_id, session?.session_start]);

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

  // Synchronize persistent notification with study timer state
  useEffect(() => {
    timerNotificationService.setActionHandler((act) => {
      if (act === "pause") pause();
      else if (act === "resume") resume();
      else if (act === "stop") stop();
    });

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

  const now = Date.now();
  const totalElapsedMs = session?.session_start ? Math.max(0, now - new Date(session.session_start).getTime()) : 0;
  const currentBreakMs = session?.break_start ? Math.max(0, now - new Date(session.break_start).getTime()) : 0;
  const accumulatedBreakMs = getAccumulatedBreakSeconds() * 1000;
  const netFocusMs = Math.max(0, totalElapsedMs - accumulatedBreakMs - (isBreak || isPaused ? currentBreakMs : 0));
  const netFocusSeconds = Math.floor(netFocusMs / 1000);

  // 1. Native Platform Alarm Scheduling on State Transitions (Start, Resume, Pause, Break, Checkpoint Change)
  useEffect(() => {
    if (!isActive || !me?.user_id || !session?.session_start || !checkpointSeconds || checkpointSeconds <= 0) return;
    if (checkpointFired) return;

    const notifId = getCheckpointNotifId(me.user_id, session.session_start);
    const sessionName = session?.subject || subject || "Study Session";
    const label = formatCheckpointLabel(checkpointSeconds);

    if (isPaused || isBreak) {
      // Cancel native OS alarm when paused or on break so it does not fire during pause
      platformNotificationScheduler.cancelCheckpoint(notifId);
      return;
    }

    if (isRunning) {
      const remainingSec = checkpointSeconds - netFocusSeconds;
      if (remainingSec > 0) {
        // Schedule native OS background checkpoint notification
        const targetDate = new Date(Date.now() + remainingSec * 1000);
        platformNotificationScheduler.scheduleCheckpoint(notifId, sessionName, label, targetDate);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isActive,
    isRunning,
    isPaused,
    isBreak,
    checkpointSeconds,
    checkpointFired,
    me?.user_id,
    session?.session_start,
    session?.subject,
    subject,
  ]);

  // 2. In-App Checkpoint Ticker Observer (Fires milestone toast & notification item when open in foreground)
  useEffect(() => {
    if (!isRunning || !me?.user_id || !session?.session_start || !checkpointSeconds || checkpointSeconds <= 0) return;
    if (checkpointFired) return;

    const notifId = getCheckpointNotifId(me.user_id, session.session_start);
    const remainingSec = checkpointSeconds - netFocusSeconds;
    if (remainingSec <= 0) {
      setCheckpointFired(true);
      try {
        const sessionKey = `roost_checkpoint_${me.user_id}_${session.session_start}`;
        localStorage.setItem(`${sessionKey}_fired`, "1");
      } catch {}

      const label = formatCheckpointLabel(checkpointSeconds);
      const sessionName = session?.subject || subject || "Study Session";

      // Fire in-app toast & notification center item if not already recorded as delivered
      if (!platformNotificationScheduler.isCheckpointDelivered(notifId)) {
        platformNotificationScheduler.markCheckpointDelivered(notifId);

        if (typeof document !== "undefined" && !document.hidden) {
          toast(`🎯 ${label} checkpoint reached`, {
            description: sessionName,
          });
        }

        notificationService.dispatchNotification({
          type: "study_checkpoint",
          title: "🎯 Study checkpoint reached",
          description: `${sessionName} · ${label} completed`,
          user_id: me.user_id,
          entity_type: "study_goal",
        });
      }
    }
  }, [
    isRunning,
    netFocusSeconds,
    checkpointSeconds,
    checkpointFired,
    me?.user_id,
    session?.session_start,
    session?.subject,
    subject,
  ]);

  // 3. Foreground Synchronization & Missed Checkpoint Catch-Up Listener (when returning from background)
  useEffect(() => {
    const handleForegroundSync = () => {
      console.log("[CHECKPOINT] Foreground synchronization");
      if (!me?.user_id || !session?.session_start || !checkpointSeconds || checkpointSeconds <= 0) return;

      const notifId = getCheckpointNotifId(me.user_id, session.session_start);
      const remainingSec = checkpointSeconds - netFocusSeconds;
      if (remainingSec <= 0 && !checkpointFired) {
        setCheckpointFired(true);
        try {
          const sessionKey = `roost_checkpoint_${me.user_id}_${session.session_start}`;
          localStorage.setItem(`${sessionKey}_fired`, "1");
        } catch {}

        // If milestone elapsed in background and was NOT yet delivered, deliver exactly ONE catch-up alert
        if (!platformNotificationScheduler.isCheckpointDelivered(notifId)) {
          platformNotificationScheduler.markCheckpointDelivered(notifId);

          const label = formatCheckpointLabel(checkpointSeconds);
          const sessionName = session?.subject || subject || "Study Session";

          toast(`🎯 ${label} checkpoint reached`, {
            description: sessionName,
          });

          notificationService.dispatchNotification({
            type: "study_checkpoint",
            title: "🎯 Study checkpoint reached",
            description: `${sessionName} · ${label} completed`,
            user_id: me.user_id,
            entity_type: "study_goal",
          });
        }
      }
    };

    let appListener: { remove: () => void } | null = null;
    if (Capacitor.isNativePlatform()) {
      App.addListener("appStateChange", (state) => {
        if (state.isActive) {
          handleForegroundSync();
        }
      }).then((l) => {
        appListener = l;
      });
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        handleForegroundSync();
      }
    };

    window.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("focus", handleForegroundSync);

    return () => {
      if (appListener) appListener.remove();
      window.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("focus", handleForegroundSync);
    };
  }, [me?.user_id, session?.session_start, checkpointSeconds, netFocusSeconds, checkpointFired]);

  const saveCheckpointConfig = (sec: number) => {
    setCheckpointSeconds(sec);
    setCheckpointFired(false);
    if (me?.user_id) {
      try {
        localStorage.setItem(`roost_checkpoint_sec_${me.user_id}`, String(sec));
        localStorage.removeItem(`roost_checkpoint_fired_${me.user_id}`);
      } catch {}
    }
  };

  const start = async () => {
    if (!subject.trim()) return;
    setAccumulatedBreakSeconds(0);
    setCheckpointFired(false);
    const sessionStart = new Date().toISOString();
    if (me?.user_id) {
      try {
        const sessionKey = `roost_checkpoint_${me.user_id}_${sessionStart}`;
        localStorage.setItem(`${sessionKey}_sec`, String(checkpointSeconds));
        localStorage.removeItem(`${sessionKey}_fired`);
      } catch {}
    }
    await updateMine({
      status: "studying",
      subject: subject.trim(),
      session_start: sessionStart,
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
    setCheckpointFired(false);
    const sessionStart = new Date().toISOString();
    if (me?.user_id) {
      try {
        const sessionKey = `roost_checkpoint_${me.user_id}_${sessionStart}`;
        localStorage.setItem(`${sessionKey}_sec`, String(checkpointSeconds));
        localStorage.removeItem(`${sessionKey}_fired`);
      } catch {}
    }
    await updateMine({
      status: "studying",
      subject: activity.name,
      session_start: sessionStart,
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
    await updateMine({ status: "studying", break_start: null });
  };

  const stop = async () => {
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
      await updateMine({ status: "online", subject: "—", session_start: null, break_start: null });
      await timerNotificationService.dismiss();
    }

    if (me?.user_id) {
      if (session?.session_start) {
        const notifId = getCheckpointNotifId(me.user_id, session.session_start);
        androidLocalNotificationsService.cancelScheduledNotification(notifId);
      }
      try {
        Object.keys(localStorage).forEach((k) => {
          if (k.startsWith(`roost_checkpoint_`) && (k.includes(`_${me.user_id}`) || k.includes(`_${me.user_id}_`))) {
            localStorage.removeItem(k);
          }
        });
      } catch {}
    }
    setSubject("");
    setNotes("");
    setSelectedActivity(null);
    setAccumulatedBreakSeconds(0);
    setCheckpointSeconds(0);
    setCheckpointFired(false);
  };

  const applyCustomCheckpoint = () => {
    const h = parseInt(customHours, 10) || 0;
    const m = parseInt(customMinutes, 10) || 0;
    const totalSec = h * 3600 + m * 60;

    if (totalSec <= 0) {
      toast.error("Please enter a duration greater than 0 minutes");
      return;
    }
    if (h < 0 || h > 24 || m < 0 || m > 59) {
      toast.error("Please enter valid hours (0-24) and minutes (0-59)");
      return;
    }

    saveCheckpointConfig(totalSec);
    setCustomDialogOpen(false);
    toast.success(`Checkpoint set to ${formatCheckpointLabel(totalSec)}`);
  };

  const isCustomSelected = checkpointSeconds > 0 && !CHECKPOINT_PRESETS.some((p) => p.seconds === checkpointSeconds);

  return (
    <div className="p-4 lg:p-6 space-y-5 max-w-[1400px]">
      <ActivityPickerDialog
        open={pickerOpen}
        onSelect={handleActivitySelected}
        onCancel={() => setPickerOpen(false)}
      />

      {/* Custom Checkpoint Dialog */}
      <Dialog open={customDialogOpen} onOpenChange={setCustomDialogOpen}>
        <DialogContent className="max-w-xs p-4 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold flex items-center gap-1.5">
              <Target className="w-4 h-4 text-primary" /> Custom Checkpoint
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 pt-2">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-muted-foreground font-medium">Hours</label>
                <Input
                  type="number"
                  min="0"
                  max="24"
                  value={customHours}
                  onChange={(e) => setCustomHours(e.target.value)}
                  className="h-9 text-xs mt-1"
                />
              </div>
              <div>
                <label className="text-[11px] text-muted-foreground font-medium">Minutes</label>
                <Input
                  type="number"
                  min="0"
                  max="59"
                  value={customMinutes}
                  onChange={(e) => setCustomMinutes(e.target.value)}
                  className="h-9 text-xs mt-1"
                />
              </div>
            </div>
          </div>
          <DialogFooter className="mt-4 flex gap-2 sm:gap-2">
            <Button variant="ghost" size="sm" onClick={() => setCustomDialogOpen(false)} className="h-8 text-xs">
              Cancel
            </Button>
            <Button size="sm" onClick={applyCustomCheckpoint} className="h-8 text-xs">
              Set Checkpoint
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground flex items-center gap-1.5 font-medium">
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
                >
                  {s}
                </button>
              ))}
            </div>

            {/* Checkpoint Selector (Replaces Mode Selector UI) */}
            <div className="space-y-1.5">
              <div className="text-[12px] font-medium flex items-center gap-1.5">
                <span>Checkpoint</span>
                <span className="text-[11px] text-muted-foreground font-normal">(optional milestone)</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {CHECKPOINT_PRESETS.map((p) => {
                  const isSelected = checkpointSeconds === p.seconds;
                  return (
                    <button
                      key={p.label}
                      onClick={() => saveCheckpointConfig(p.seconds)}
                      className={cn(
                        "text-[11.5px] px-3 py-1 rounded-full border transition-all font-medium touch-target min-h-[32px]",
                        isSelected
                          ? "bg-primary border-primary text-primary-foreground shadow-sm"
                          : "bg-muted/40 border-border text-foreground hover:bg-muted"
                      )}
                    >
                      {p.label}
                    </button>
                  );
                })}

                {/* Custom Checkpoint Pill */}
                <button
                  onClick={() => setCustomDialogOpen(true)}
                  className={cn(
                    "text-[11.5px] px-3 py-1 rounded-full border transition-all font-medium touch-target min-h-[32px]",
                    isCustomSelected
                      ? "bg-primary border-primary text-primary-foreground shadow-sm"
                      : "bg-muted/40 border-border text-foreground hover:bg-muted"
                  )}
                >
                  {isCustomSelected ? formatCheckpointLabel(checkpointSeconds) : "Custom"}
                </button>
              </div>
            </div>

            <div>
              <label className="text-[12px] font-medium">Notes (optional)</label>
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What are you covering?" className="text-[13px] min-h-[56px] mt-1.5" />
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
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
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
                  {isBreak ? "On break" : isPaused ? "Paused" : "Studying"}
                </div>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-[15px] font-semibold tracking-tight text-foreground">{session?.subject}</span>
                  {checkpointSeconds > 0 && (
                    <span className="text-[11.5px] px-2 py-0.5 rounded-full bg-primary/10 border border-primary/20 text-primary font-medium flex items-center gap-1 shrink-0">
                      <span>🎯</span>
                      <span>{formatCheckpointLabel(checkpointSeconds)}</span>
                    </span>
                  )}
                </div>
                {selectedActivity && (
                  <div className="text-[11px] text-muted-foreground mt-0.5">{selectedActivity.name}</div>
                )}
              </div>
              {(isBreak || isPaused) && (
                <div className="text-[11px] text-muted-foreground font-mono tabular-nums shrink-0">
                  {isBreak ? "Break" : "Paused"} {formatDuration(currentBreakMs)}
                </div>
              )}
            </div>

            {/* Stopwatch Hero Timer */}
            <motion.div
              key={status}
              initial={{ opacity: 0.6 }}
              animate={{ opacity: 1 }}
              className="font-mono text-6xl md:text-7xl tabular-nums font-semibold tracking-tight text-foreground"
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
                onClick={stop}
                className="gap-1.5 text-destructive hover:text-destructive hover:bg-destructive/10"
              >
                <Square className="w-3.5 h-3.5" /> Stop
              </Button>
            </div>
          </div>
        )}
      </div>

      <div>
        <div className="text-[12px] uppercase tracking-wider text-muted-foreground mb-2 font-medium">Who's studying now · live</div>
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
                  <Avatar className="w-7 h-7 border border-border">
                    {m.avatar_url && <AvatarImage src={m.avatar_url} alt={m.name} />}
                    <AvatarFallback className="text-[10px]" style={{ backgroundColor: m.color + "22", color: m.color }}>{m.initials}</AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <div className="text-[13px] font-medium truncate text-foreground">{m.name}{m.user_id === me?.user_id && <span className="text-muted-foreground font-normal"> · you</span>}</div>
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
