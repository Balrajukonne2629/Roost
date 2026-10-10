import * as React from "react";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerFooter,
} from "@/components/ui/drawer";
import { cn } from "@/lib/utils";

export interface ResponsiveSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  contentClassName?: string;
  headerClassName?: string;
  footerClassName?: string;
}

export function ResponsiveSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  className,
  contentClassName,
  headerClassName,
  footerClassName,
}: ResponsiveSheetProps) {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent className={cn("h-[90dvh] max-h-[92dvh] flex flex-col p-0 rounded-t-2xl mt-0", className)}>
          <DrawerHeader className={cn("px-4 py-3 border-b text-left shrink-0", headerClassName)}>
            <DrawerTitle className="text-base font-semibold">{title}</DrawerTitle>
            {description && (
              <p className="text-xs text-muted-foreground mt-0.5">{description}</p>
            )}
          </DrawerHeader>

          <div className={cn("flex-1 overflow-y-auto px-4 py-3 overscroll-contain", contentClassName)}>
            {children}
          </div>

          {footer && (
            <DrawerFooter className={cn("px-4 py-3 border-t bg-background shrink-0 mt-0 pb-safe", footerClassName)}>
              {footer}
            </DrawerFooter>
          )}
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn("max-w-lg w-[calc(100vw-2rem)] max-h-[90vh] flex flex-col p-0 gap-0", className)}>
        <DialogHeader className={cn("px-5 py-4 border-b shrink-0", headerClassName)}>
          <DialogTitle className="text-base font-semibold">{title}</DialogTitle>
          {description && (
            <p className="text-xs text-muted-foreground mt-0.5">{description}</p>
          )}
        </DialogHeader>

        <div className={cn("flex-1 overflow-y-auto px-5 py-4", contentClassName)}>
          {children}
        </div>

        {footer && (
          <DialogFooter className={cn("px-5 py-3 border-t bg-muted/30 shrink-0", footerClassName)}>
            {footer}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
