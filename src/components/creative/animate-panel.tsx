"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Download, Loader2, Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Pick } from "@/components/ui/pick";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { Switch } from "@/components/ui/switch";
import type { SizePreset } from "@/lib/creative/sizes";

// Animated export: the saved design as a short story video, made in the
// browser (canvas + MediaRecorder), so it costs nothing and needs no service.
// A slow zoom, the story progress bar and hearts floating up, recorded in real
// time. MP4 where the browser can record it (Chrome, Edge, Safari), else WebM.

type Opts = { seconds: number; zoom: boolean; bar: boolean; hearts: boolean; fade: boolean };
const FPS = 30;
const LONG_SIDE = 1080;

// The same "random" hearts every time, so the preview matches the video.
function seeded(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

type Heart = { born: number; x: number; drift: number; size: number; speed: number; color: string };
function hearts(seconds: number, accent: string): Heart[] {
  const rnd = seeded(42);
  const colors = [accent, "#ff4d6d", "#ffffff", "#ff8fab"];
  const out: Heart[] = [];
  for (let t = 0.6; t < seconds - 0.8; t += 0.22 + rnd() * 0.35) {
    out.push({ born: t, x: 0.78 + rnd() * 0.14, drift: 0.02 + rnd() * 0.04, size: 0.035 + rnd() * 0.03, speed: 0.22 + rnd() * 0.12, color: colors[Math.floor(rnd() * colors.length)] });
  }
  return out;
}

function heartPath(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.3);
  ctx.bezierCurveTo(x, y, x - s * 0.5, y, x - s * 0.5, y + s * 0.3);
  ctx.bezierCurveTo(x - s * 0.5, y + s * 0.6, x, y + s * 0.8, x, y + s);
  ctx.bezierCurveTo(x, y + s * 0.8, x + s * 0.5, y + s * 0.6, x + s * 0.5, y + s * 0.3);
  ctx.bezierCurveTo(x + s * 0.5, y, x, y, x, y + s * 0.3);
  ctx.closePath();
}

const ease = (t: number) => t * t * (3 - 2 * t);

/** Draws one frame at `t` seconds. */
function drawFrame(ctx: CanvasRenderingContext2D, img: HTMLImageElement, t: number, o: Opts, list: Heart[]) {
  const { width: W, height: H } = ctx.canvas;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  const k = o.zoom ? 1 + 0.08 * ease(Math.min(t / o.seconds, 1)) : 1;
  const w = W * k, h = H * k;
  ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);

  if (o.hearts) {
    for (const p of list) {
      const age = t - p.born;
      const life = 1 / p.speed;
      if (age < 0 || age > life) continue;
      const s = p.size * W;
      const y = H * (0.92 - age * p.speed * 0.85);
      const x = W * p.x + Math.sin(age * 4 + p.born) * W * p.drift;
      ctx.globalAlpha = Math.min(1, age * 4) * (1 - age / life);
      ctx.fillStyle = p.color;
      heartPath(ctx, x, y, s * (0.8 + Math.min(age * 2, 0.2)));
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  if (o.bar) {
    const g = ctx.createLinearGradient(0, 0, 0, H * 0.12);
    g.addColorStop(0, "rgba(0,0,0,0.35)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H * 0.12);
    const pad = W * 0.03, y = Math.max(H * 0.015, 8), bh = Math.max(Math.round(W * 0.006), 3);
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.beginPath(); ctx.roundRect(pad, y, W - pad * 2, bh, bh / 2); ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.roundRect(pad, y, (W - pad * 2) * Math.min(t / o.seconds, 1), bh, bh / 2); ctx.fill();
  }

  if (o.fade && t < 0.5) {
    ctx.fillStyle = `rgba(0,0,0,${1 - t / 0.5})`;
    ctx.fillRect(0, 0, W, H);
  }
}

const noSubscribe = () => () => {};

function recorderType() {
  if (typeof MediaRecorder === "undefined") return null;
  for (const t of ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"]) {
    if (MediaRecorder.isTypeSupported(t)) return t;
  }
  return null;
}

export function AnimatePanel({ open, onOpenChange, imageUrl, size, accent, title }: {
  open: boolean; onOpenChange: (open: boolean) => void; imageUrl: string; size: SizePreset; accent: string; title: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [loaded, setLoaded] = useState<{ url: string; img: HTMLImageElement | null; error?: string } | null>(null);
  const [opts, setOpts] = useState<Opts>({ seconds: 8, zoom: true, bar: true, hearts: true, fade: true });
  const [state, setState] = useState<"idle" | "playing" | "recording">("idle");
  const [error, setError] = useState<string | null>(null);
  const stop = useRef<() => void>(() => {});
  const scale = Math.min(1, LONG_SIDE / Math.max(size.w, size.h));
  const W = Math.round((size.w * scale) / 2) * 2, H = Math.round((size.h * scale) / 2) * 2;
  const type = useSyncExternalStore(noSubscribe, recorderType, () => null);

  // The saved picture at this size (same site, so the canvas can record it).
  const img = loaded?.url === imageUrl ? loaded.img : null;
  const loadError = loaded?.url === imageUrl ? loaded.error : undefined;
  useEffect(() => {
    if (!open) return;
    const i = new Image();
    i.onload = () => setLoaded({ url: imageUrl, img: i });
    i.onerror = () => setLoaded({ url: imageUrl, img: null, error: "The design couldn't be loaded. Save it and try again." });
    i.src = imageUrl;
  }, [open, imageUrl]);

  // Still frame while idle.
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (ctx && img && state === "idle") drawFrame(ctx, img, opts.seconds * 0.35, opts, hearts(opts.seconds, accent));
  }, [img, opts, state, accent]);

  useEffect(() => () => stop.current(), []);

  const run = useCallback((record: boolean) => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx || !img) return;
    setError(null);
    const list = hearts(opts.seconds, accent);
    let rec: MediaRecorder | null = null;
    const chunks: Blob[] = [];
    if (record) {
      if (!type) { setError("This browser can't record video. Try Chrome, Edge or Safari."); return; }
      rec = new MediaRecorder(ctx.canvas.captureStream(FPS), { mimeType: type, videoBitsPerSecond: 8_000_000 });
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        const blob = new Blob(chunks, { type: type.split(";")[0] });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${title.replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "design"}-${size.id}.${type.includes("mp4") ? "mp4" : "webm"}`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      };
      rec.start();
    }
    setState(record ? "recording" : "playing");
    const t0 = performance.now();
    let frame = 0;
    const tick = () => {
      const t = (performance.now() - t0) / 1000;
      drawFrame(ctx, img, Math.min(t, opts.seconds), opts, list);
      if (t < opts.seconds) frame = requestAnimationFrame(tick);
      else finish();
    };
    const finish = () => {
      cancelAnimationFrame(frame);
      if (rec && rec.state !== "inactive") rec.stop();
      setState("idle");
    };
    // Stopping early throws the recording away (nothing downloads).
    stop.current = () => {
      if (rec && rec.state !== "inactive") { rec.onstop = null; rec.stop(); }
      rec = null;
      finish();
    };
    frame = requestAnimationFrame(tick);
  }, [img, opts, accent, type, title, size.id]);

  const set = <K extends keyof Opts>(k: K, v: Opts[K]) => setOpts((o) => ({ ...o, [k]: v }));
  const busy = state !== "idle";

  return (
    <ResponsivePanel id="design-animate" open={open} onOpenChange={(o) => { if (!o) stop.current(); onOpenChange(o); }}
      title="Animate" description="A short story video of this design: a slow zoom, the story bar and hearts. Made in your browser, free." bodyClassName="space-y-4">
      <div className="grid place-items-center rounded-xl border bg-muted/40 p-3">
        <canvas ref={canvas} width={W} height={H} className="h-auto max-h-[55vh] w-auto max-w-full rounded-md bg-black" style={{ aspectRatio: `${W} / ${H}` }} aria-label="Video preview" />
        {!img && !loadError && <Loader2 className="mt-2 size-5 animate-spin text-muted-foreground" />}
      </div>
      {(error || loadError) && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error || loadError}</p>}

      <fieldset disabled={busy} className="grid grid-cols-2 gap-3 text-sm">
        <div className="col-span-2 space-y-1.5">
          <Label>Length</Label>
          <Pick label="Length" value={String(opts.seconds)} onChange={(v) => set("seconds", Number(v))}
            options={[5, 8, 10, 15].map((s) => ({ value: String(s), label: `${s} seconds` }))} />
        </div>
        {([["zoom", "Slow zoom"], ["bar", "Story bar"], ["hearts", "Hearts"], ["fade", "Fade in"]] as const).map(([k, label]) => (
          <label key={k} className="flex items-center gap-2">
            <Switch checked={opts[k]} onCheckedChange={(v) => set(k, v)} /> {label}
          </label>
        ))}
      </fieldset>

      <div className="flex flex-wrap gap-2">
        {state === "playing"
          ? <Button variant="outline" onClick={() => stop.current()}><Square className="size-4" /> Stop</Button>
          : <Button variant="outline" disabled={!img || busy} onClick={() => run(false)}><Play className="size-4" /> Preview</Button>}
        <Button disabled={!img || busy || !type} onClick={() => run(true)}>
          {state === "recording" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
          {state === "recording" ? `Recording (${opts.seconds}s)…` : `Download ${type?.includes("mp4") ? "MP4" : "video"}`}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Recording plays the video once in real time, then it downloads.
        {type && !type.includes("mp4") ? " This browser saves WebM; Instagram and Facebook accept MP4, so use Chrome, Edge or Safari for that." : ""}
        {" "}Keep this tab open while it records.
      </p>
    </ResponsivePanel>
  );
}
