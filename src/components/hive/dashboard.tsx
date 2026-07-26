import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Play, Upload, CheckSquare, Megaphone, Flame, Users, Coffee, Circle, ArrowUpRight, CalendarPlus, WifiOff, CalendarDays, Clock } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { formatDuration, statusMeta, useLiveSessions } from "@/lib/live-sessions";
import { useAuth } from "@/lib/auth";
import { useExams } from "@/lib/exams";
import { useCalendar, eventTypeMeta, type CalendarEvent } from "@/lib/calendar";
import { ExamDialog } from "./exam-dialog";
import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

function useTick(intervalMs = 1000) {
  const [, setT] = useState(0);
  useEffect(() => {
    const i = setInterval(() => setT((n) => n + 1), intervalMs);
    return () => clearInterval(i);
  }, [intervalMs]);
}

import { getMemberCurrentTodayHours, getMemberSessionMs, formatHumanHours } from "@/lib/analytics-engine";

export function Dashboard() {
  useTick(1000);
  const { members, ready, teamStreak } = useLiveSessions();
  const { profile } = useAuth();
  const { next: legacyExam } = useExams();
  const { todayEvents, tomorrowEvents, upcomingExams, events } = useCalendar();
  const [examOpen, setExamOpen] = useState(false);
  const now = Date.now();

  // Prefer exams stored as calendar events; fall back to the legacy exams table.
  const calExam = upcomingExams[0];
  const nextExam = calExam
    ? { name: calExam.title, subject: calExam.subject ?? "", date: calExam.starts_at }
    : legacyExam
      ? { name: legacyExam.name, subject: legacyExam.subject ?? "", date: legacyExam.exam_date }
      : null;

  const dailyTeamGoalHours = Math.max(6 * Math.max(members.length, 1), Number(profile?.daily_goal_hours ?? 6) * Math.max(members.length, 1));

  const getMemberTodayHours = (m: any) => {
    return getMemberCurrentTodayHours(m, now, profile?.id || "");
  };

  const totalToday = members.reduce((s, m) => s + getMemberTodayHours(m), 0);
  const online = members.filter((m) => m.online);
  const studying = members.filter((m) => m.status === "studying" || m.status === "coding" || m.status === "reading");

  useEffect(() => {
    console.log("[STUDY_TIMER_TRACE] Step 12: Dashboard UI refresh rendered", {
      totalTodayHours: totalToday.toFixed(2),
      studyingCount: studying.length,
      membersCount: members.length,
    });
  }, [totalToday, studying.length, members.length]);
  const onBreak = members.filter((m) => m.status === "break");
  const offlineCount = members.length - online.length;

  const examMs = nextExam ? new Date(nextExam.date).getTime() - now : 0;
  const daysLeft = nextExam ? Math.max(0, Math.floor(examMs / 86400000)) : 0;
  const hoursLeft = nextExam ? Math.max(0, Math.floor((examMs % 86400000) / 3600000)) : 0;

  const upcomingDeadlines = events
    .filter((e) => ["assignment", "project_deadline", "placement", "hackathon"].includes(e.event_type) && new Date(e.starts_at).getTime() > now)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    .slice(0, 4);
  const upcomingStudy = events
    .filter((e) => e.event_type === "study" && new Date(e.starts_at).getTime() > now)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    .slice(0, 4);


  const quickActions = [
    { label: "Start study", icon: Play, to: "/timer" },
    { label: "Upload resource", icon: Upload, to: "/vault" },
    { label: "Create task", icon: CheckSquare, to: "/tasks" },
    { label: "Announcement", icon: Megaphone, to: "/announcements" },
  ];

  return (
    <div className="p-4 lg:p-6 max-w-[1400px] space-y-5">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
        <div className="min-w-0">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Workspace · Hive</div>
          <h1 className="text-lg font-semibold tracking-tight mt-0.5 truncate">Today</h1>
        </div>
        <div className="text-[12px] text-muted-foreground shrink-0 truncate">
          {new Date().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
        </div>
      </header>

      {/* Team */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <div className="text-[12px] uppercase tracking-wider text-muted-foreground">Teammates</div>
          <span className="text-[12.5px] font-medium text-foreground/80">{online.length} online</span>
        </div>
        {members.length === 0 ? (
          <div className="hive-card p-6 text-center space-y-1">
            <div className="text-[13px] font-medium">Your workspace is empty</div>
            <div className="text-[12px] text-muted-foreground">Share this app link with your study group. Anyone who signs up will appear here in real time.</div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
            {members.map((m, i) => {
              const meta = statusMeta[m.status];
              const isSessionActive = m.status === "studying" || m.status === "coding" || m.status === "reading" || m.status === "break" || m.status === "paused";
              
              const sessionMs = getMemberSessionMs(m, now, profile?.id || "");

              return (
                <motion.div
                  key={m.user_id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.03 }}
                  className="hive-card p-3 space-y-2.5 hover:border-primary/30 transition-colors"
                >
                  <div className="flex items-start gap-2.5">
                    <div className="relative">
                      <Avatar className="w-9 h-9">
                        {m.avatar_url && <AvatarImage src={m.avatar_url} alt={m.name} />}
                        <AvatarFallback className="text-[11px] font-medium" style={{ backgroundColor: m.color + "22", color: m.color }}>
                          {m.initials}
                        </AvatarFallback>
                      </Avatar>
                      <span className={cn("absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-card", meta.dot)} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-medium truncate">{m.name}</div>
                      <div className="text-[11px] text-muted-foreground truncate">{m.department || "—"}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 text-[11.5px]">
                    <span className={cn("w-1.5 h-1.5 rounded-full", meta.dot)} />
                    <span className="text-muted-foreground">{meta.label}</span>
                    {m.status !== "offline" && m.status !== "online" && <span className="text-foreground/80 truncate">· {m.subject}</span>}
                  </div>

                  <div className="flex items-end justify-between pt-1">
                    <div>
                      <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Session</div>
                      <div className="font-mono text-[13px] tabular-nums">{isSessionActive && m.session_start ? formatDuration(sessionMs) : "—"}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Today</div>
                      <div className="text-[13px] tabular-nums">{formatHumanHours(getMemberTodayHours(m))}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Streak</div>
                      <div className="text-[13px] tabular-nums flex items-center gap-0.5 justify-end">
                        <Flame className="w-3 h-3 text-status-break" />
                        {m.streak}
                      </div>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </section>

      {/* Team progress + exam */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className="hive-card p-4 lg:col-span-2 space-y-3">
          <div className="flex items-baseline justify-between">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Team study today</div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-2xl font-semibold tabular-nums">{formatHumanHours(totalToday)}</span>
                <span className="text-[12px] text-muted-foreground">/ {formatHumanHours(dailyTeamGoalHours)} goal</span>
              </div>
            </div>
          </div>
          <Progress value={Math.min(100, (totalToday / Math.max(dailyTeamGoalHours, 1)) * 100)} className="h-1.5" />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
            <MiniStat icon={Circle} iconClass="text-status-studying fill-status-studying" label="Studying" value={studying.length} />
            <MiniStat icon={Coffee} iconClass="text-status-break" label="On break" value={onBreak.length} />
            <MiniStat icon={Users} iconClass="text-primary" label="Online" value={online.length} />
            <MiniStat icon={WifiOff} iconClass="text-muted-foreground" label="Offline" value={offlineCount} />
          </div>
        </div>

        <div className="hive-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Next exam</div>
            <button onClick={() => setExamOpen(true)} className="text-[11px] text-primary hover:underline flex items-center gap-0.5">
              <CalendarPlus className="w-3 h-3" /> Add
            </button>
          </div>
          {nextExam ? (
            <>
              <div>
                <div className="text-[15px] font-medium">{nextExam.name}</div>
                <div className="text-[11.5px] text-muted-foreground mt-0.5">
                  {new Date(nextExam.date).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                  {nextExam.subject && <> · {nextExam.subject}</>}
                </div>
              </div>
              <div className="flex items-end gap-3 pt-1">
                <div>
                  <div className="text-2xl font-semibold tabular-nums leading-none">{daysLeft}</div>
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground mt-1">days</div>
                </div>
                <div>
                  <div className="text-2xl font-semibold tabular-nums leading-none text-muted-foreground">{hoursLeft}</div>
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground mt-1">hours</div>
                </div>
              </div>
            </>
          ) : (
            <div className="text-[12.5px] text-muted-foreground">No upcoming exams.</div>
          )}
        </div>
      </section>

      {/* Calendar widgets */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        <EventList title="Today" empty="Nothing today." events={todayEvents} />
        <EventList title="Tomorrow" empty="Nothing tomorrow." events={tomorrowEvents} />
        <EventList title="Upcoming deadlines" empty="No deadlines coming up." events={upcomingDeadlines} />
        <EventList title="Upcoming study" empty="No study sessions scheduled." events={upcomingStudy} />
      </section>


      <section>
        <SectionHeader title="Quick actions" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          {quickActions.map((a) => (
            <Link
              key={a.label}
              to={a.to}
              className="hive-card p-3 min-h-[44px] flex items-center gap-2.5 hover:border-primary/40 hover:bg-accent/40 transition-colors group touch-target"
            >
              <div className="w-7 h-7 rounded-md bg-primary/10 text-primary grid place-items-center border border-primary/20 shrink-0">
                <a.icon className="w-3.5 h-3.5" />
              </div>
              <span className="text-[13px] font-medium truncate">{a.label}</span>
              <ArrowUpRight className="w-3 h-3 ml-auto text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
            </Link>
          ))}
        </div>
      </section>

      <ExamDialog open={examOpen} onOpenChange={setExamOpen} />
    </div>
  );
}

function SectionHeader({ title, hint, small }: { title: string; hint?: string; small?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between", small ? "mb-1" : "mb-2.5")}>
      <h2 className={cn("font-medium tracking-tight", small ? "text-[12px] uppercase tracking-wider text-muted-foreground" : "text-[13px]")}>
        {title}
      </h2>
      {hint && <span className="text-[11px] text-muted-foreground">{hint}</span>}
    </div>
  );
}

function MiniStat({ icon: Icon, iconClass, label, value }: { icon: typeof Circle; iconClass?: string; label: string; value: number }) {
  return (
    <div className="rounded-md border bg-muted/30 px-3 py-2">
      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <Icon className={cn("w-3 h-3", iconClass)} />
        {label}
      </div>
      <div className="text-[15px] font-semibold tabular-nums mt-0.5">{value}</div>
    </div>
  );
}

function EventList({ title, events, empty }: { title: string; events: CalendarEvent[]; empty: string }) {
  return (
    <div className="hive-card p-3 space-y-2">
      <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted-foreground">
        <CalendarDays className="w-3 h-3" /> {title}
      </div>
      {events.length === 0 ? (
        <div className="text-[12px] text-muted-foreground py-2">{empty}</div>
      ) : (
        <ul className="space-y-1">
          {events.slice(0, 4).map((e) => (
            <li key={e.id}>
              <Link to="/calendar" className="flex items-start gap-2 rounded px-1.5 py-1 hover:bg-accent/40">
                <span className="w-1 self-stretch rounded mt-0.5" style={{ backgroundColor: e.color }} />
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] truncate">{e.title}</div>
                  <div className="text-[10.5px] text-muted-foreground flex items-center gap-1.5">
                    <Clock className="w-2.5 h-2.5" />
                    {new Date(e.starts_at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                    <span style={{ color: e.color }}>· {eventTypeMeta(e.event_type).label}</span>
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ComingSoon({ title, description }: { title: string; description: string }) {
  return (
    <div className="p-6 max-w-[1400px]">
      <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Hive</div>
      <h1 className="text-lg font-semibold tracking-tight mt-0.5">{title}</h1>
      <p className="text-[13px] text-muted-foreground mt-1 max-w-lg">{description}</p>
      <div className="mt-5 hive-card p-6 text-[13px] text-muted-foreground">
        This module is scaffolded. Real-time data will light up once the workspace database is connected.
      </div>
    </div>
  );
}

export { Button };
