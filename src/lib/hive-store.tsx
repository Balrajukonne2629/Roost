import { type ReactNode } from "react";

// ── Types ──────────────────────────────────────────────────────────────────
// Shared across Quick Add dialog and other UI surfaces.
export type Priority = "low" | "medium" | "high";
export type ResourceKind = "file" | "drive" | "github" | "youtube" | "note";
export type QuickAddKind = "task" | "project" | "resource" | "announcement" | "event";

// ── HiveStoreProvider ──────────────────────────────────────────────────────
// Thin passthrough kept so app-shell's provider tree compiles without changes.
export function HiveStoreProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

// ── Quick Add trigger ──────────────────────────────────────────────────────
// Cross-component event to open the Quick Add dialog.
export function openQuickAdd(kind?: QuickAddKind) {
  window.dispatchEvent(new CustomEvent("hive:quick-add", { detail: { kind } }));
}
