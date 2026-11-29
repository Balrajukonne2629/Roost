import { useState, useEffect } from "react";

/**
 * Shared navigation animation controller.
 * Triggers one-shot decorative animations on intentional navigation clicks,
 * cancels previous unfinished animations on route change, and prevents
 * replay on already-active routes.
 */
let currentAnimatingRoute: string | null = null;
let animationTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<(route: string | null) => void>();

export function triggerNavAnimation(targetRoute: string) {
  if (animationTimer) {
    clearTimeout(animationTimer);
    animationTimer = null;
  }
  currentAnimatingRoute = targetRoute;
  listeners.forEach((fn) => fn(currentAnimatingRoute));

  // Auto-reset single-shot animation after completion
  animationTimer = setTimeout(() => {
    currentAnimatingRoute = null;
    animationTimer = null;
    listeners.forEach((fn) => fn(null));
  }, 560);
}

export function cancelNavAnimation() {
  if (animationTimer) {
    clearTimeout(animationTimer);
    animationTimer = null;
  }
  if (currentAnimatingRoute !== null) {
    currentAnimatingRoute = null;
    listeners.forEach((fn) => fn(null));
  }
}

export function useNavAnimation() {
  const [animatingRoute, setAnimatingRoute] = useState<string | null>(currentAnimatingRoute);

  useEffect(() => {
    const handler = (route: string | null) => setAnimatingRoute(route);
    listeners.add(handler);
    return () => {
      listeners.delete(handler);
    };
  }, []);

  return {
    animatingRoute,
    triggerNavAnimation,
    cancelNavAnimation,
  };
}
