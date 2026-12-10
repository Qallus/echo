"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { cn } from "@/lib/utils";

// Shared scroll plumbing for the one-call homepage (/home-preview/call).
// A pinned act holds the screen while the visitor scrolls `span` screens,
// and hands its children a progress value from 0 to 1. With reduced motion
// the act takes its normal height and shows its finished state (p = 1).

const reduceQuery = "(prefers-reduced-motion: reduce)";
const subscribe = (cb: () => void) => {
  const mq = window.matchMedia(reduceQuery);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
export function useReducedMotion() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(reduceQuery).matches, () => false);
}

export const clamp = (n: number, a = 0, b = 1) => Math.min(b, Math.max(a, n));
// Progress through a window [from, to] of the act, 0 to 1.
export const seg = (p: number, from: number, to: number) => clamp((p - from) / (to - from));

// Progress of an element through its own scroll distance, updated once per frame.
export function useProgress(ref: React.RefObject<HTMLElement | null>, off = false) {
  const [p, setP] = useState(off ? 1 : 0);
  useEffect(() => {
    if (off) return;
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    let visible = false;
    const paint = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      const travel = r.height - window.innerHeight;
      // Quantized so React skips frames where nothing visible changes.
      setP(Math.round(clamp(travel > 0 ? -r.top / travel : r.top < 0 ? 1 : 0) * 500) / 500);
    };
    const schedule = () => { if (visible && !frame) frame = requestAnimationFrame(paint); };
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) schedule(); }, { rootMargin: "50% 0px" });
    io.observe(el);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      io.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [ref, off]);
  return off ? 1 : p;
}

// A pinned act. `span` is how many screens of scrolling it holds for.
export function Pinned({ span, status, label, className, stageClassName, children }: {
  span: number; status: string | ((p: number) => string); label: string;
  className?: string; stageClassName?: string; children: (p: number, still: boolean) => ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const still = useReducedMotion();
  const p = useProgress(ref, still);
  return (
    <section ref={ref} aria-label={label} data-call-status={typeof status === "function" ? status(p) : status}
      className={cn("relative", className)} style={still ? undefined : { height: `calc(100svh + ${span * 100}svh)` }}>
      <div className={cn(still ? "relative min-h-[calc(100svh-3.5rem)]" : "sticky top-14 h-[calc(100svh-3.5rem)] overflow-hidden", stageClassName)}>
        {children(p, still)}
      </div>
    </section>
  );
}
