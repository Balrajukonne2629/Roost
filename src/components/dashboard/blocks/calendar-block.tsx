import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  CalendarDays,
  Plus,
  ArrowUpRight,
  Clock,
  Repeat,
  MapPin,
  Calendar as CalendarIcon,
} from "lucide-react";
import { DashboardCard } from "../common/dashboard-card";
import { DashboardCardSkeleton } from "../common/dashboard-skeleton";
import { useDashboardCalendar } from "../hooks/use-dashboard-calendar";
import { openQuickAdd } from "@/lib/hive-store";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type CalendarTab = "today" | "upcoming7d" | "deadlines";

export function CalendarBlock() {
  const {
    todayEvents,
    upcoming7dEvents,
    upcomingDeadlines,
    totalTodayCount,
    totalUpcomingCount,
    loading,
    getEventTypeMeta,
  } = useDashboardCalendar();

  const [activeTab, setActiveTab] = useState<CalendarTab>("today");

  const formatTime = (isoString: string) => {
    return new Date(isoString).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const formatDateShort = (isoString: string) => {
    return new Date(isoString).toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
  };

  return (
    <DashboardCard
      title="Calendar & Schedule"
      icon={<CalendarDays className="w-4 h-4 text-primary" />}
      badge={
        totalTodayCount > 0 ? (
          <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 font-mono font-bold bg-primary/10 text-primary">
            {totalTodayCount} Today
          </Badge>
        ) : null
      }
      action={
        <div className="flex items-center gap-2">
          <button
            onClick={() => openQuickAdd("event")}
            className="text-xs font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Event</span>
          </button>
          <span className="text-border/80">|</span>
          <Link
            to="/calendar"
            className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-0.5"
          >
            <span>View</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      }
    >
      {/* Sub-tabs header */}
      <div className="flex items-center gap-1 p-1 bg-muted/40 rounded-xl mb-3 text-xs">
        <button
          onClick={() => setActiveTab("today")}
          className={cn(
            "flex-1 py-1 px-2 rounded-lg font-medium transition-all text-center cursor-pointer",
            activeTab === "today"
              ? "bg-card text-foreground shadow-xs font-semibold"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          Today ({totalTodayCount})
        </button>
        <button
          onClick={() => setActiveTab("upcoming7d")}
          className={cn(
            "flex-1 py-1 px-2 rounded-lg font-medium transition-all text-center cursor-pointer",
            activeTab === "upcoming7d"
              ? "bg-card text-foreground shadow-xs font-semibold"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          Next 7 Days ({totalUpcomingCount})
        </button>
        <button
          onClick={() => setActiveTab("deadlines")}
          className={cn(
            "flex-1 py-1 px-2 rounded-lg font-medium transition-all text-center cursor-pointer",
            activeTab === "deadlines"
              ? "bg-card text-foreground shadow-xs font-semibold"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          Deadlines ({upcomingDeadlines.length})
        </button>
      </div>

      {loading ? (
        <DashboardCardSkeleton lines={3} />
      ) : activeTab === "today" ? (
        todayEvents.length === 0 ? (
          <div className="py-8 flex flex-col items-center justify-center text-center rounded-xl border border-dashed border-border/70 bg-muted/20 px-3">
            <CalendarIcon className="w-6 h-6 text-muted-foreground/40 mb-1.5" />
            <p className="text-xs font-semibold text-foreground">Clear schedule today</p>
            <p className="text-[11px] text-muted-foreground mt-0.5 mb-3">
              No meetings, lectures, or study sessions scheduled for today.
            </p>
            <button
              onClick={() => openQuickAdd("event")}
              className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Schedule Event</span>
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {todayEvents.map((evt) => {
              const meta = getEventTypeMeta(evt.event_type as any);
              return (
                <div
                  key={evt.id}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-card border border-border/60 hover:border-primary/40 transition-colors text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: evt.color || meta.color }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-foreground truncate">{evt.title}</span>
                        {evt.is_occurrence && (
                          <span title="Recurring event">
                            <Repeat className="w-3 h-3 text-muted-foreground/60 shrink-0" />
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-muted-foreground mt-0.5">
                        {evt.subject && <span className="font-medium text-foreground/80">{evt.subject}</span>}
                        {evt.location && (
                          <span className="flex items-center gap-0.5 truncate">
                            <MapPin className="w-2.5 h-2.5" />
                            {evt.location}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <span className="font-mono text-[11.5px] text-primary font-medium shrink-0 ml-2">
                    {formatTime(evt.starts_at)}
                  </span>
                </div>
              );
            })}
          </div>
        )
      ) : activeTab === "upcoming7d" ? (
        upcoming7dEvents.length === 0 ? (
          <div className="py-8 flex flex-col items-center justify-center text-center rounded-xl border border-dashed border-border/70 bg-muted/20 px-3">
            <Clock className="w-6 h-6 text-muted-foreground/40 mb-1.5" />
            <p className="text-xs font-semibold text-foreground">No events in the next 7 days</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Plan your week ahead by scheduling study events.
            </p>
          </div>
        ) : (
          <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
            {upcoming7dEvents.slice(0, 6).map((evt) => {
              const meta = getEventTypeMeta(evt.event_type as any);
              return (
                <div
                  key={evt.id}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-muted/30 border border-border/50 hover:bg-muted/50 transition-colors text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: evt.color || meta.color }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-foreground truncate">{evt.title}</div>
                      <div className="text-[10.5px] text-muted-foreground flex items-center gap-1.5 mt-0.5">
                        <span className="capitalize">{meta.label}</span>
                        {evt.is_occurrence && <Repeat className="w-2.5 h-2.5 text-muted-foreground" />}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-[11px] font-medium text-foreground">{formatDateShort(evt.starts_at)}</div>
                    <div className="font-mono text-[10px] text-muted-foreground">{formatTime(evt.starts_at)}</div>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        upcomingDeadlines.length === 0 ? (
          <div className="py-8 flex flex-col items-center justify-center text-center rounded-xl border border-dashed border-border/70 bg-muted/20 px-3">
            <p className="text-xs font-medium text-muted-foreground">No upcoming deadlines</p>
          </div>
        ) : (
          <div className="space-y-2">
            {upcomingDeadlines.slice(0, 5).map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between p-2.5 rounded-xl bg-amber-500/5 border border-amber-500/20 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-foreground truncate">{d.title}</div>
                  <div className="text-[10.5px] text-muted-foreground capitalize mt-0.5">
                    {d.event_type.replace("_", " ")} · {formatDateShort(d.starts_at)}
                  </div>
                </div>
                <span className="text-[11px] font-mono text-primary font-semibold shrink-0 ml-2">
                  {formatTime(d.starts_at)}
                </span>
              </div>
            ))}
          </div>
        )
      )}
    </DashboardCard>
  );
}
