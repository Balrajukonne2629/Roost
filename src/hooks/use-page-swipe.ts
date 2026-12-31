import { useNavigate } from "@tanstack/react-router";
import { useLayoutEffect, useRef } from "react";

type Page = { to: "/timer" | "/tasks" | "/" | "/calendar"; label: string };

export function completesSwipe(distance: number, width: number, elapsed: number) {
  const travel = Math.abs(distance);
  return travel >= width * 0.28 || (travel >= 48 && travel / Math.max(1, elapsed) >= 0.55);
}

function ownsGesture(target: Element, root: HTMLElement) {
  if (target.closest(
    "input, textarea, select, [contenteditable], [role=slider], [role=dialog], [data-no-swipe], [data-focus-mode]"
  )) return true;
  for (let el: Element | null = target; el && el !== root; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth && /auto|scroll/.test(getComputedStyle(el).overflowX)) {
      return true;
    }
  }
  return false;
}

export function usePageSwipe(pages: readonly Page[], pathname: string, teamId?: string) {
  const ref = useRef<HTMLElement>(null);
  const incoming = useRef<{ to: string; offset: number } | null>(null);
  const navigate = useNavigate();

  useLayoutEffect(() => {
    const main = ref.current;
    const index = pages.findIndex(page => page.to === pathname);
    if (!main || index < 0) return;
    const shell = main.parentElement;
    const slide = (offset: number) => {
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        main.animate([{ transform: `translateX(${offset}px)` }, { transform: "none" }],
          { duration: 180, easing: "ease-out" });
      }
    };
    if (incoming.current?.to === pathname) slide(incoming.current.offset);
    incoming.current = null;
    let start: { x: number; y: number; time: number } | undefined;
    let dx = 0;
    const reset = () => {
      start = undefined;
      dx = 0;
      main.style.removeProperty("transform");
      shell?.removeAttribute("data-swipe");
      shell?.style.removeProperty("--reveal");
    };
    const cancel = () => {
      if (dx) slide(dx);
      reset();
    };
    const down = (event: TouchEvent) => {
      if (start) cancel();
      const { clientX: x, clientY: y } = event.touches[0];
      if (event.touches.length !== 1 || window.innerWidth >= 1024 ||
        x < 24 || x > window.innerWidth - 24 || !(event.target instanceof Element) ||
        document.querySelector('[role="dialog"][data-state="open"], [role="menu"][data-state="open"]') ||
        ownsGesture(event.target, main)) return;
      start = { x, y, time: event.timeStamp };
    };
    const move = (event: TouchEvent) => {
      if (!start) return;
      if (event.touches.length !== 1 || !event.cancelable) return cancel();
      const x = event.touches[0].clientX - start.x;
      const y = event.touches[0].clientY - start.y;
      if (!dx) {
        // Claim the first horizontal move before the WebView gives it to native scrolling.
        if (!x && !y) return;
        if (Math.abs(x) < Math.abs(y) * 1.5) return cancel();
      }
      const destination = pages[index - Math.sign(x)];
      if (!destination || !x) return cancel();
      event.preventDefault();
      dx = x;
      if (shell) {
        shell.dataset.swipe = destination.label;
        shell.style.setProperty("--reveal", (dx > 0 ? dx / 2 : main.clientWidth + dx / 2) + "px");
      }
      main.style.transform = `translate3d(${dx}px,0,0)`;
    };
    const up = (event: TouchEvent) => {
      if (!start || !dx || !completesSwipe(dx, main.clientWidth, event.timeStamp - start.time)) {
        return cancel();
      }
      const { to } = pages[index - Math.sign(dx)];
      incoming.current = { to, offset: dx - Math.sign(dx) * main.clientWidth };
      void navigate({ to }).finally(reset);
    };
    main.addEventListener("touchstart", down, { passive: true });
    main.addEventListener("touchmove", move, { passive: false });
    main.addEventListener("touchend", up);
    main.addEventListener("touchcancel", cancel);
    return () => {
      reset();
      main.removeEventListener("touchstart", down);
      main.removeEventListener("touchmove", move);
      main.removeEventListener("touchend", up);
      main.removeEventListener("touchcancel", cancel);
    };
  }, [navigate, pages, pathname, teamId]);

  return ref;
}
