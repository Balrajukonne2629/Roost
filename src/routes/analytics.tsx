import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useLiveSessions } from "@/lib/live-sessions";

export const Route = createFileRoute("/analytics")({
  head: () => ({
    meta: [
      { title: "Analytics · Roost" },
      { name: "description", content: "Daily study heatmap, subject breakdown, and team comparison." },
      { property: "og:title", content: "Analytics · Roost" },
      { property: "og:description", content: "Daily study heatmap, subject breakdown, and team comparison." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AnalyticsPage,
});

interface Row {
  id: string; user_id: string; subject: string;
  started_at: string; ended_at: string | null;
  focus_seconds: number; break_seconds: number;
}

function AnalyticsPage() {
  const { user } = useAuth();
  const { members } = useLiveSessions();
  const [rows, setRows] = useState<Row[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const since = new Date(Date.now() - 90 * 24 * 3600 * 1000).toISOString();
      const { data } = await supabase.from("study_sessions").select("id,user_id,subject,started_at,ended_at,focus_seconds,break_seconds").gte("started_at", since).order("started_at", { ascending: false });
      if (!cancelled && data) setRows(data as Row[]);
    })();
    const ch = supabase.channel("study_sessions_rt").on("postgres_changes", { event: "*", schema: "public", table: "study_sessions" }, () => {
      supabase.from("study_sessions").select("id,user_id,subject,started_at,ended_at,focus_seconds,break_seconds").order("started_at", { ascending: false }).limit(500).then(({ data }) => { if (data) setRows(data as Row[]); });
    }).subscribe();
    return () => { cancelled = true; supabase.removeChannel(ch); };
  }, []);

  const mine = useMemo(() => rows.filter((r) => r.user_id === user?.id), [rows, user]);

  const totalsMine = useMemo(() => {
    const now = Date.now();
    const day = 24 * 3600 * 1000;
    const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
    let today = 0, week = 0, month = 0, year = 0, longest = 0, breaks = 0;
    for (const r of mine) {
      const t = new Date(r.started_at).getTime();
      const h = r.focus_seconds / 3600;
      if (t >= startOfToday.getTime()) today += h;
      if (t >= now - 7 * day) week += h;
      if (t >= now - 30 * day) month += h;
      if (t >= now - 365 * day) year += h;
      longest = Math.max(longest, r.focus_seconds);
      breaks += r.break_seconds;
    }
    return { today, week, month, year, longest, breaks };
  }, [mine]);

  const teamTotals = useMemo(() => {
    const now = Date.now(), day = 24 * 3600 * 1000;
    const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
    let today = 0, week = 0, month = 0;
    for (const r of rows) {
      const t = new Date(r.started_at).getTime();
      const h = r.focus_seconds / 3600;
      if (t >= startOfToday.getTime()) today += h;
      if (t >= now - 7 * day) week += h;
      if (t >= now - 30 * day) month += h;
    }
    return { today, week, month };
  }, [rows]);

  const heat = useMemo(() => {
    const days = 91;
    const map = new Map<string, number>();
    const end = new Date(); end.setHours(0, 0, 0, 0);
    for (const r of mine) {
      const d = new Date(r.started_at); d.setHours(0, 0, 0, 0);
      const k = d.toISOString().slice(0, 10);
      map.set(k, (map.get(k) ?? 0) + r.focus_seconds / 3600);
    }
    const cells: { date: string; hours: number }[] = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(end); d.setDate(end.getDate() - i);
      const k = d.toISOString().slice(0, 10);
      cells.push({ date: k, hours: map.get(k) ?? 0 });
    }
    return cells;
  }, [mine]);

  const subjects = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of mine) m.set(r.subject || "Untitled", (m.get(r.subject || "Untitled") ?? 0) + r.focus_seconds / 3600);
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [mine]);

  const online = members.filter(m => m.online);
  const studying = online.filter(m => m.status === "studying");
  const onBreak = online.filter(m => m.status === "break");

  const focusScore = Math.round(totalsMine.week > 0 ? Math.min(100, (totalsMine.week / (members[0]?.today_hours ? 7 * 4 : 28)) * 100) : 0);
  const focusRatio = mine.length ? Math.round(100 * mine.reduce((s, r) => s + r.focus_seconds, 0) / Math.max(1, mine.reduce((s, r) => s + r.focus_seconds + r.break_seconds, 0))) : 0;

  return (
    <div className="p-4 lg:p-6 max-w-[1400px] mx-auto space-y-4">
      <div>
        <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Insights</div>
        <h1 className="text-lg font-semibold tracking-tight mt-0.5">Analytics</h1>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <Stat label="Today" value={`${totalsMine.today.toFixed(1)}h`} />
        <Stat label="This week" value={`${totalsMine.week.toFixed(1)}h`} />
        <Stat label="This month" value={`${totalsMine.month.toFixed(1)}h`} />
        <Stat label="This year" value={`${totalsMine.year.toFixed(1)}h`} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className="hive-card p-4 lg:col-span-2">
          <div className="text-[12.5px] font-medium mb-2">Study heatmap (last 13 weeks)</div>
          <div className="grid grid-flow-col grid-rows-7 gap-[3px] overflow-x-auto">
            {heat.map((c) => {
              const level = c.hours >= 4 ? 4 : c.hours >= 2 ? 3 : c.hours >= 1 ? 2 : c.hours > 0 ? 1 : 0;
              const bg = ["bg-muted", "bg-primary/25", "bg-primary/45", "bg-primary/70", "bg-primary"][level];
              return <div key={c.date} title={`${c.date}: ${c.hours.toFixed(1)}h`} className={`w-3 h-3 rounded-sm ${bg}`} />;
            })}
          </div>
        </div>
        <div className="hive-card p-4">
          <div className="text-[12.5px] font-medium mb-2">Subject breakdown</div>
          {subjects.length === 0 ? (
            <div className="text-[12px] text-muted-foreground">Log a study session to see subjects.</div>
          ) : (
            <div className="space-y-2">
              {subjects.map(([name, h]) => {
                const max = subjects[0][1] || 1;
                return (
                  <div key={name}>
                    <div className="flex justify-between text-[11.5px]"><span className="truncate">{name}</span><span className="text-muted-foreground">{h.toFixed(1)}h</span></div>
                    <div className="h-1.5 bg-muted rounded-full overflow-hidden"><div className="h-full bg-primary" style={{ width: `${(h / max) * 100}%` }} /></div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className="hive-card p-4">
          <div className="text-[12.5px] font-medium mb-2">Focus & productivity</div>
          <div className="grid grid-cols-2 gap-3">
            <Metric label="Focus ratio" value={`${focusRatio}%`} />
            <Metric label="Weekly score" value={`${focusScore}`} />
            <Metric label="Longest session" value={`${Math.round(totalsMine.longest / 60)}m`} />
            <Metric label="Break time" value={`${Math.round(totalsMine.breaks / 60)}m`} />
          </div>
        </div>
        <div className="hive-card p-4">
          <div className="text-[12.5px] font-medium mb-2">Team today</div>
          <div className="grid grid-cols-2 gap-3">
            <Metric label="Team hours" value={`${teamTotals.today.toFixed(1)}h`} />
            <Metric label="Week" value={`${teamTotals.week.toFixed(1)}h`} />
            <Metric label="Online" value={`${online.length}`} />
            <Metric label="Studying" value={`${studying.length}`} />
            <Metric label="On break" value={`${onBreak.length}`} />
            <Metric label="Members" value={`${members.length}`} />
          </div>
        </div>
        <div className="hive-card p-4">
          <div className="text-[12.5px] font-medium mb-2">Team comparison (7d)</div>
          <div className="space-y-1.5">
            {members.length === 0 ? (
              <div className="text-[12px] text-muted-foreground">No teammates yet.</div>
            ) : members.map((m) => {
              const h = rows.filter(r => r.user_id === m.user_id && new Date(r.started_at).getTime() >= Date.now() - 7 * 24 * 3600 * 1000).reduce((s, r) => s + r.focus_seconds / 3600, 0);
              const max = Math.max(1, ...members.map(mm => rows.filter(r => r.user_id === mm.user_id && new Date(r.started_at).getTime() >= Date.now() - 7 * 24 * 3600 * 1000).reduce((s, r) => s + r.focus_seconds / 3600, 0)));
              return (
                <div key={m.user_id}>
                  <div className="flex justify-between text-[11.5px]"><span className="truncate">{m.name}</span><span className="text-muted-foreground">{h.toFixed(1)}h</span></div>
                  <div className="h-1.5 bg-muted rounded-full overflow-hidden"><div className="h-full bg-primary" style={{ width: `${(h / max) * 100}%` }} /></div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="hive-card p-3">
      <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold mt-0.5">{value}</div>
    </div>
  );
}
function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10.5px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="text-[15px] font-semibold mt-0.5">{value}</div>
    </div>
  );
}
