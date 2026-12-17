import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useSyncExternalStore, type ReactNode } from "react";
import { Drawer } from "vaul";
import { cn } from "@/lib/utils";

const DESKTOP_QUERY = "(min-width: 768px)";

function subscribeMedia(callback: () => void) {
  const mq = window.matchMedia(DESKTOP_QUERY);
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

function getIsDesktop() {
  return typeof window !== "undefined" && window.matchMedia(DESKTOP_QUERY).matches;
}

export interface ResponsiveSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}

/**
 * Single popup primitive (R-UI-01): bottom sheet (vaul) on mobile, dialog on desktop.
 * Uses dvh, internal scroll, edge margins, and a sticky footer so primary actions stay visible
 * when the mobile keyboard is open at 360px.
 */
export function ResponsiveSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  className,
}: ResponsiveSheetProps) {
  const isDesktop = useSyncExternalStore(subscribeMedia, getIsDesktop, () => true);

  if (isDesktop) {
    return (
      <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px]" />
          <DialogPrimitive.Content
            className={cn(
              "fixed top-1/2 left-1/2 z-50 flex max-h-[85dvh] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-lg outline-none",
              className
            )}
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-5 py-4">
              <div className="min-w-0">
                <DialogPrimitive.Title className="text-base font-semibold">
                  {title}
                </DialogPrimitive.Title>
                {description && (
                  <DialogPrimitive.Description className="mt-1 text-sm text-muted-foreground">
                    {description}
                  </DialogPrimitive.Description>
                )}
              </div>
              <DialogPrimitive.Close
                aria-label="Close"
                className="touch-target inline-flex items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              >
                <X className="size-4" />
              </DialogPrimitive.Close>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
            {footer && (
              <div className="shrink-0 border-t border-border bg-card px-5 py-3">{footer}</div>
            )}
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    );
  }

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} repositionInputs={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Drawer.Content
          className={cn(
            "fixed inset-x-2 bottom-0 z-50 mx-auto flex max-h-[90dvh] max-w-lg flex-col overflow-hidden rounded-t-2xl border border-b-0 border-border bg-card text-card-foreground shadow-lg outline-none",
            className
          )}
        >
          <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-muted" />
          <div className="shrink-0 border-b border-border px-4 py-3">
            <Drawer.Title className="text-base font-semibold">{title}</Drawer.Title>
            {description && (
              <Drawer.Description className="mt-0.5 text-sm text-muted-foreground">
                {description}
              </Drawer.Description>
            )}
          </div>
          <div className="touch-scrolling flex-1 overflow-y-auto px-4 py-3">{children}</div>
          {footer && (
            <div className="pb-safe shrink-0 border-t border-border bg-card px-4 py-3">{footer}</div>
          )}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
