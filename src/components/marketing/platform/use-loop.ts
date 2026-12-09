"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const noop = () => () => {};
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Milliseconds into a repeating loop, for the platform page's small
// animations. Runs only while the element is on screen; with reduced motion
// it holds at the end of the loop (everything shown, nothing moving).
export function useLoop<T extends HTMLElement>(period: number, step = 100) {
  const ref = useRef<T>(null);
  const still = useSyncExternalStore(noop, reduced, () => false);
  const [t, setT] = useState(0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: "100px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (still || !visible) return;
    const id = setInterval(() => setT((x) => (x + step) % period), step);
    return () => clearInterval(id);
  }, [still, visible, period, step]);

  return { ref, t: still ? period - 1 : t };
}

// 0 → 1 as t goes from a to b.
export const between = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));
