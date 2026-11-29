import React from "react";
import { cn } from "@/lib/utils";

/**
 * Knowledge Vault Navigation Icon.
 * Non-negotiable invariant: The outer book body, covers, and binding spine
 * remain 100% pixel-stationary. Only the single identifiable page surface
 * flips around the binding axis at (12px, 14px).
 */
export function VaultBookNavIcon({ className, ...props }: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("lucide lucide-book-open", className)}
      aria-hidden="true"
      {...props}
    >
      {/* Central Binding Spine: Stationary */}
      <path d="M12 7v14" className="vault-spine" />

      {/* Complete Book Silhouette & Outer Covers: 100% Stationary */}
      <path
        d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"
        className="vault-body"
      />

      {/* Identifiable Movable Page Surface: Turns around spine hinge at (12px, 14px) */}
      <path
        d="M12 7c3.5-3.5 7-3.5 8.5-2.5v13c-1.5-1-5-1-8.5 2.5"
        className="vault-page-sheet"
      />
    </svg>
  );
}

/**
 * Calendar Navigation Icon.
 * Non-negotiable invariant: The outer calendar frame, binder line, and pins
 * remain 100% pixel-stationary. Only the front calendar page sheet flips
 * backward around the top binder hinge at y=10.
 */
export function CalendarNavIcon({ className, ...props }: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("lucide lucide-calendar", className)}
      aria-hidden="true"
      {...props}
    >
      {/* Top Binding Pins: Stationary */}
      <path d="M8 2v4" className="calendar-pin-1" />
      <path d="M16 2v4" className="calendar-pin-2" />

      {/* Outer Calendar Box Frame: 100% Stationary */}
      <rect width="18" height="18" x="3" y="4" rx="2" className="calendar-frame" />

      {/* Top Header / Binder Dividing Line: Stationary */}
      <path d="M3 10h18" className="calendar-binder" />

      {/* Movable Front Page Sheet: Flips backward around hinge at (12px, 10px) */}
      <path
        d="M5 10v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9"
        className="calendar-page-sheet"
      />
    </svg>
  );
}
