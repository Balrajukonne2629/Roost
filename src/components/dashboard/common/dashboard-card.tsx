import { type ReactNode } from "react";
import { cn } from "@/lib/utils";

interface DashboardCardProps {
  title?: string;
  subtitle?: string;
  badge?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
}

export function DashboardCard({
  title,
  subtitle,
  badge,
  action,
  icon,
  children,
  className,
  contentClassName,
}: DashboardCardProps) {
  return (
    <section
      className={cn(
        "rounded-2xl bg-card border border-border/80 shadow-xs flex flex-col justify-between transition-colors overflow-hidden",
        className
      )}
    >
      {(title || action || icon || badge) && (
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-border/60">
          <div className="flex items-center gap-2.5 min-w-0">
            {icon && <div className="text-muted-foreground shrink-0">{icon}</div>}
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                {title && (
                  <h3 className="text-[12px] font-bold uppercase tracking-wider text-muted-foreground truncate">
                    {title}
                  </h3>
                )}
                {badge}
              </div>
              {subtitle && (
                <p className="text-[11px] text-muted-foreground/80 mt-0.5 truncate">{subtitle}</p>
              )}
            </div>
          </div>
          {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
        </div>
      )}
      <div className={cn("p-5 flex-1", contentClassName)}>{children}</div>
    </section>
  );
}
