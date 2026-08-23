import { useState, useEffect } from "react";
import { Plus, X, Megaphone, CheckSquare, Upload, Play, Sparkles } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { openQuickAdd } from "@/lib/hive-store";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";

export function DashboardFab() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  const actions = [
    {
      label: "Announcement",
      icon: Megaphone,
      onClick: () => openQuickAdd("announcement"),
    },
    {
      label: "Create task",
      icon: CheckSquare,
      onClick: () => openQuickAdd("task"),
    },
    {
      label: "Upload resource",
      icon: Upload,
      onClick: () => openQuickAdd("resource"),
    },
    {
      label: "Start study",
      icon: Play,
      onClick: () => navigate({ to: "/timer" }),
    },
  ];

  return (
    <>
      {/* ─── DESKTOP (≥768px): Hive Assistant Quick-Launcher ─── */}
      <button
        onClick={() => navigate({ to: "/assistant" })}
        aria-label="Open AI Assistant"
        title="Open AI Assistant"
        className="hidden md:flex fixed bottom-10 right-8 z-50 w-14 h-14 rounded-full shadow-lg border border-primary-foreground/10 items-center justify-center transition-all duration-200 active:scale-95 bg-primary text-primary-foreground hover:bg-primary/90 focus:outline-none cursor-pointer"
      >
        <Sparkles className="w-6 h-6" />
      </button>

      {/* ─── MOBILE (<768px): Quick-Access Menu ─── */}
      <div className="md:hidden">
        <AnimatePresence>
          {open && (
            <>
              {/* Backdrop dialog for tap-outside */}
              <motion.div
                key="fab-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                role="dialog"
                aria-label="Quick Actions Menu"
                data-state="open"
                onClick={() => setOpen(false)}
                className="fixed inset-0 bg-black/40 backdrop-blur-[1px] z-40"
              />

              {/* Vertically stacked actions directly above the FAB */}
              <div
                key="fab-actions"
                className="fixed bottom-[100px] right-5 z-50 flex flex-col gap-2.5 items-end pb-safe"
              >
                {actions.map((act, idx) => {
                  const Icon = act.icon;
                  return (
                    <motion.button
                      key={act.label}
                      initial={{ opacity: 0, y: 12, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.95 }}
                      transition={{ duration: 0.15, delay: (actions.length - 1 - idx) * 0.03 }}
                      onClick={() => {
                        act.onClick();
                        setOpen(false);
                      }}
                      className="flex items-center gap-2.5 px-4 py-2.5 rounded-full bg-card border border-border text-foreground text-[13px] font-medium shadow-md hover:bg-muted active:scale-95 transition-all touch-target"
                    >
                      <Icon className="w-4 h-4 text-primary shrink-0" />
                      <span>{act.label}</span>
                    </motion.button>
                  );
                })}
              </div>
            </>
          )}
        </AnimatePresence>

        {/* Mobile FAB Button */}
        <button
          onClick={() => setOpen((prev) => !prev)}
          aria-label={open ? "Close quick actions" : "Open quick actions"}
          className={cn(
            "fixed bottom-8 right-5 z-50 w-14 h-14 rounded-full shadow-lg border border-primary-foreground/10 flex items-center justify-center transition-all duration-200 active:scale-95 pb-safe touch-target focus:outline-none",
            "bg-primary text-primary-foreground hover:bg-primary/90"
          )}
        >
          <motion.div
            animate={{ rotate: open ? 90 : 0 }}
            transition={{ duration: 0.2 }}
          >
            {open ? <X className="w-6 h-6" /> : <Plus className="w-6 h-6" />}
          </motion.div>
        </button>
      </div>
    </>
  );
}

