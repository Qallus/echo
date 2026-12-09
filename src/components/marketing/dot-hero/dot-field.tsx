"use client";

import { useEffect, useRef } from "react";
import { SCENES, type Box } from "./scenes";

// A field of dots that forms the current scene's picture (see scenes.ts).
// Faint waves ripple across the whole field, dots part around the pointer,
// and each dot eases toward its new size at its own pace, so scenes melt
// into each other. Pauses off screen; one still frame with reduced motion.

type Props = { scene: number; className?: string };

const GAP_WIDE = 8, GAP_NARROW = 9; // px between dots
const MOUSE_R = 90; // px the pointer pushes dots away
const ACCENT = { light: "#10b981", dark: "#34d399" }; // emerald 500 / 400

export function DotField({ scene, className }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef({ index: scene, since: 0 });

  // A new scene restarts its own clock.
  useEffect(() => { sceneRef.current = { index: scene, since: performance.now() }; }, [scene]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const off = document.createElement("canvas");
    const o = off.getContext("2d", { willReadFrequently: true });
    if (!ctx || !o) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let w = 0, h = 0, gap = GAP_WIDE, cols = 0, rows = 0, box: Box = { x: 0, y: 0, s: 1 };
    let size = new Float32Array(0), speed = new Float32Array(0), accent = new Uint8Array(0);
    let ink = "#0a0a0a", green = ACCENT.light;
    const mouse = { x: -9999, y: -9999 };

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = r.width; h = r.height;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      gap = w < 768 ? GAP_NARROW : GAP_WIDE;
      cols = Math.ceil(w / gap) + 1; rows = Math.ceil(h / gap) + 1;
      off.width = cols; off.height = rows;
      // Wide: the picture sits on the right; narrow: centered.
      // Wide: a little high, so the card can sit under its lower right.
      const s = w >= 768 ? Math.min(cols * 0.4, rows * 0.72) : Math.min(cols * 0.8, rows * 0.62);
      const cx = w >= 768 ? cols * 0.7 : cols / 2;
      const cy = w >= 768 ? rows * 0.42 : rows * 0.36;
      box = { x: cx - s / 2, y: cy - s / 2, s };
      size = new Float32Array(cols * rows);
      speed = new Float32Array(cols * rows).map(() => 0.05 + Math.random() * 0.07);
      accent = new Uint8Array(cols * rows);
      const style = getComputedStyle(canvas);
      ink = style.color || ink;
      green = document.documentElement.classList.contains("dark") ? ACCENT.dark : ACCENT.light;
    };

    const frame = (now: number) => {
      const sc = SCENES[sceneRef.current.index % SCENES.length];
      const t = (now - sceneRef.current.since) / 1000;
      o.clearRect(0, 0, cols, rows);
      sc.draw(o, still ? 2 : t, box);
      const px = o.getImageData(0, 0, cols, rows).data;
      const time = now / 1000;
      const cx = (box.x + box.s / 2) * gap, cy = (box.y + box.s / 2) * gap;

      ctx.clearRect(0, 0, w, h);
      // Four brightness steps per color keep it to a few fills a frame.
      const buckets: Path2D[][] = [[], []].map(() => [new Path2D(), new Path2D(), new Path2D(), new Path2D()]);
      const maxR = gap * 0.42;
      for (let r = 0; r < rows; r++) {
        for (let q = 0; q < cols; q++) {
          const i = r * cols + q, p = i * 4;
          const target = px[p + 3] / 255;
          if (px[p + 3] > 40) accent[i] = px[p + 1] > 128 && px[p] < 100 ? 1 : 0;
          size[i] += (target - size[i]) * (still ? 1 : speed[i]);
          let x = q * gap, y = r * gap;
          // Waves rolling out from the picture's center.
          const d = Math.hypot(x - cx, y - cy);
          const wave = 0.09 + 0.07 * Math.sin(d * 0.022 - time * 1.6);
          let v = Math.max(size[i], wave * Math.max(0, 1 - d / (w * 0.9)));
          // The pointer pushes dots aside and makes them pop.
          const mx = x - mouse.x, my = y - mouse.y, md = Math.hypot(mx, my);
          if (md < MOUSE_R && md > 0.1) {
            const k = 1 - md / MOUSE_R;
            x += (mx / md) * k * gap * 1.6; y += (my / md) * k * gap * 1.6;
            v = Math.min(1, v + k * 0.25);
          }
          if (v < 0.04) continue;
          const rad = maxR * Math.sqrt(v);
          const step = Math.min(3, Math.floor(v * 4));
          const path = buckets[accent[i] && size[i] > 0.2 ? 1 : 0][step];
          path.moveTo(x + rad, y); path.arc(x, y, rad, 0, Math.PI * 2);
        }
      }
      for (let c = 0; c < 2; c++) {
        ctx.fillStyle = c ? green : ink;
        for (let s = 0; s < 4; s++) { ctx.globalAlpha = [0.18, 0.4, 0.7, 1][s]; ctx.fill(buckets[c][s]); }
      }
      ctx.globalAlpha = 1;
    };

    let raf = 0, visible = true;
    const loop = (now: number) => { frame(now); raf = visible ? requestAnimationFrame(loop) : 0; };
    const start = () => { if (!raf && !still) raf = requestAnimationFrame(loop); };

    resize();
    if (still) frame(performance.now());
    else start();

    const ro = new ResizeObserver(() => { resize(); if (still) frame(performance.now()); });
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting && !document.hidden; if (visible) start(); });
    io.observe(canvas);
    const onVis = () => { visible = !document.hidden; if (visible) start(); };
    document.addEventListener("visibilitychange", onVis);
    const onMove = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; };
    const onLeave = () => { mouse.x = mouse.y = -9999; };
    const host = canvas.parentElement ?? canvas;
    host.addEventListener("pointermove", onMove);
    host.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  // In still mode the scene effect doesn't repaint, so the first scene stays.
  return <canvas ref={ref} aria-hidden className={className} />;
}
