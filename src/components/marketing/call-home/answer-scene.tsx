"use client";

import { useEffect, useRef, useState } from "react";
import { Bot, CalendarCheck, Phone, PhoneForwarded, PhoneIncoming, PhoneOff, Pill, User } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { StatusBar, TabBar } from "./app-screen";
import { Plate, type Art } from "./art";
import { seg } from "./pinned";

// Act 3: one photograph, wide: Ruth at her kitchen counter, holding her phone
// up to read it (answer-wide, made on a green screen that was then cleaned to
// black). The camera pushes all the way in, past out-of-focus leaves
// (answer-leaves), turning a little so the phone ends upright, until the
// screen fills the frame. The real Redial screen is pinned onto the phone's
// screen with a perspective transform, and fills with the calls Redial handled.

// The phone screen's corners in answer-wide, as fractions of the image:
// top left, top right, bottom right, bottom left.
const QUAD = [[0.4963, 0.3948], [0.5246, 0.398], [0.5107, 0.5314], [0.4805, 0.5248]] as const;
const PHONE = { x: 0.503, y: 0.462 }; // its centre: the zoom's target
const SCREEN = { w: 294, h: 640 };

export const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

// Lays a w x h box onto four points (CSS matrix3d, origin top left).
export function onto(w: number, h: number, q: number[][]) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / den, k = (dx1 * dy3 - dx3 * dy1) / den;
  const a = x1 - x0 + g * x1, b = x3 - x0 + k * x3, d = y1 - y0 + g * y1, e = y3 - y0 + k * y3;
  return `matrix3d(${a / w},${d / w},0,${g / w},${b / h},${e / h},0,${k / h},0,0,1,0,${x0},${y0},0,1)`;
}

export type Box = { w: number; h: number };
export type Stage = { W: number; H: number; x: number; y: number };

// A 16:9 stage that covers the box, slid sideways so `fx` stays in view.
export function stage(box: Box, fx: number): Stage {
  const H = Math.max(box.h, (box.w * 9) / 16), W = (H * 16) / 9;
  const x = Math.min(0, Math.max(box.w - W, box.w / 2 - fx * W));
  return { W, H, x, y: (box.h - H) / 2 };
}

// Positions a layer on the stage, scaled (and turned) about point `o`.
export function onStage(st: Stage, scale: number, o: { x: number; y: number }, turn = 0) {
  return {
    left: st.x, top: st.y, width: st.W, height: st.H,
    transformOrigin: `${o.x * st.W}px ${o.y * st.H}px`,
    transform: `rotate(${turn}deg) scale(${scale})`,
  };
}

// The box a component fills, measured.
export function useBox() {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, box] as const;
}

export function AnswerScene({ art, p, still }: { art: Art; p: number; still: boolean }) {
  const [ref, box] = useBox();
  const q = still ? 0.9 : p;
  const mobile = (box?.w ?? 1024) < 768;
  const k = ease(seg(q, 0.06, 0.8)); // the push in
  const z = 1 + (mobile ? 3.2 : 3.5) * k;
  const capB = seg(q, 0.38, 0.46);

  return (
    <div ref={ref} className="absolute inset-0 overflow-hidden">
      {box && <Layers art={art} box={box} q={q} z={z} k={k} />}
      <div aria-hidden className="pointer-events-none absolute inset-0" style={{ opacity: 0.85 * k, background: "radial-gradient(ellipse 60% 70% at 50% 45%, transparent 40%, rgb(14 12 10 / 0.9))" }} />
      <div className="absolute inset-x-0 bottom-0 ch-h58 ch-botfade" />
      <div className="absolute inset-x-0 bottom-0 z-10 mx-auto max-w-6xl px-5 pb-8 sm:px-6 md:pb-14">
        <div className="grid max-w-md">
          <div className="col-start-1 row-start-1" style={{ opacity: 1 - capB }} aria-hidden={capB > 0.5}>
            <h2 className="ch-display text-4xl leading-tight font-medium sm:text-5xl">Redial answers your call.</h2>
            <p className="mt-3 text-base ch-soft sm:text-lg">
              It finds out who&apos;s calling and why, puts the important ones through and takes a message for the rest.
            </p>
          </div>
          <div className="col-start-1 row-start-1" style={{ opacity: capB }} aria-hidden={capB <= 0.5}>
            <p className="ch-display text-3xl leading-tight font-medium sm:text-5xl">Pick up your phone to answers.</p>
            <p className="mt-3 text-base ch-soft sm:text-lg">Every call, sorted: who it was, what they wanted, and what&apos;s already done.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function Layers({ art, box, q, z, k }: { art: Art; box: Box; q: number; z: number; k: number }) {
  const s = stage(box, PHONE.x);
  const quad = QUAD.map(([x, y]) => [x * s.W, y * s.H]);
  const turn = -7 * k; // the phone leans in the photo; end with it upright
  const zl = 1 + (z - 1) * 0.9 + 0.6 * k;
  return (
    <>
      <div className="absolute will-change-transform" style={onStage(s, z, PHONE, turn)}>
        <Plate art={art} name="answer-wide" eager />
        <div aria-hidden className="absolute top-0 left-0 overflow-hidden" style={{ width: SCREEN.w, height: SCREEN.h, transformOrigin: "0 0", transform: onto(SCREEN.w, SCREEN.h, quad), borderRadius: 30 }}>
          <Screen q={q} />
        </div>
      </div>
      {/* Leaves close to the camera: they rush past and out of frame. */}
      <div className="pointer-events-none absolute" style={{ ...onStage(s, zl, { x: 0.15, y: 0.9 }), opacity: 1 - seg(q, 0.3, 0.5), filter: "blur(4px)" }}>
        <Plate art={art} name="answer-leaves" eager />
      </div>
    </>
  );
}

// The phone first shows a call ringing in, then Redial picking it up, before
// it settles into the list of calls handled.
function IncomingCall({ q, style }: { q: number; style: React.CSSProperties }) {
  const picked = seg(q, 0.16, 0.22); // Redial answers
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center bg-gradient-to-b from-zinc-800 to-zinc-950 px-6 pt-16 pb-12 text-white" style={style}>
      <p className="flex items-center gap-1.5 text-xs text-white/60">
        {picked < 0.5 ? <><PhoneIncoming className="size-3.5" /> Incoming call</> : <><Bot className="size-3.5" /> Redial answered</>}
      </p>
      <p className="mt-3 text-2xl font-semibold">Desert Sky Dental</p>
      <p className="text-sm text-white/60">(480) 555-0142 · Phoenix, AZ</p>
      <div className="relative mt-10 grid size-24 place-items-center">
        <span className="absolute inset-0 animate-ping rounded-full bg-sky-400/30" style={{ opacity: 1 - picked }} />
        <span className="grid size-20 place-items-center rounded-full bg-sky-500/20 ring-1 ring-sky-300/40">
          <span className="flex h-8 items-end gap-1" aria-hidden>
            {[0.5, 0.9, 0.6, 1, 0.7].map((h, i) => (
              <span key={i} className="w-1.5 rounded-full bg-sky-300" style={{ height: `${(0.35 + h * 0.65 * picked) * 100}%` }} />
            ))}
          </span>
        </span>
      </div>
      <p className="mt-5 text-center text-sm text-white/80" style={{ opacity: picked }}>Redial is finding out why they&apos;re calling.<br />Your phone stays quiet.</p>
      <div className="mt-auto flex w-full justify-around" style={{ opacity: 1 - picked }}>
        <span className="grid size-14 place-items-center rounded-full bg-red-500"><PhoneOff className="size-6" /></span>
        <span className="grid size-14 place-items-center rounded-full bg-emerald-500"><Phone className="size-6" /></span>
      </div>
    </div>
  );
}

// What Ruth sees: the calls Redial handled while she was busy, then Ask.
const LOG = [
  { at: 0.42, who: "Dana, Desert Sky Dental", tag: "Message", Icon: CalendarCheck, note: "Cleaning Thursday 9:00 AM · added to calendar" },
  { at: 0.48, who: "Katie", tag: "Put through", Icon: PhoneForwarded, note: "Your daughter. Redial connected her right away." },
  { at: 0.54, who: "Pharmacy", tag: "Message", Icon: Pill, note: "Your refill is ready for pickup." },
  { at: 0.6, who: "(602) 555-0118", tag: "Ended", Icon: PhoneOff, note: "Spam. Ended without ringing you." },
];

function Screen({ q }: { q: number }) {
  const ask = seg(q, 0.66, 0.7), reply = seg(q, 0.72, 0.84);
  const answer = "Pick up your refill. Your cleaning is Thursday at 9:00, already on your calendar.";
  const call = 1 - seg(q, 0.34, 0.4); // the incoming call, until the log takes over
  return (
    <div className="dark relative flex h-full flex-col bg-background text-foreground">
      {call > 0 && <IncomingCall q={q} style={{ opacity: call }} />}
      <StatusBar />
      <div className="flex shrink-0 items-center gap-1.5 border-b px-4 py-2.5">
        <span className="text-xs font-semibold">Today</span>
        <span className="ml-auto text-[11px] text-muted-foreground">Handled by Redial</span>
      </div>
      <div className="flex-1 space-y-2 overflow-hidden px-3 pt-3">
        {LOG.map((c) => {
          const t = seg(q, c.at, c.at + 0.05);
          return (
            <article key={c.who} className="rounded-xl border bg-card p-2.5" style={{ opacity: t, transform: `translateY(${(1 - t) * 10}px)` }}>
              <div className="flex items-center gap-2">
                <h3 className="min-w-0 flex-1 truncate text-xs font-semibold">{c.who}</h3>
                <Badge variant={c.tag === "Ended" ? "destructive" : "secondary"} className="h-4 px-1.5 text-[10px]">{c.tag}</Badge>
              </div>
              <p className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground"><c.Icon className="size-3 shrink-0" />{c.note}</p>
            </article>
          );
        })}
        <div className="space-y-2 pt-1 text-[11px]" style={{ opacity: ask }}>
          <p className="ml-auto flex w-fit max-w-[85%] gap-1.5 rounded-lg bg-primary/10 px-2.5 py-1.5"><User className="mt-0.5 size-3 shrink-0" />Anything I need to do today?</p>
          {reply > 0 && (
            <p className={cn("flex max-w-[90%] gap-1.5 rounded-lg bg-card px-2.5 py-1.5")}>
              <Bot className="mt-0.5 size-3 shrink-0 text-muted-foreground" />{answer.slice(0, Math.round(answer.length * reply))}
            </p>
          )}
        </div>
      </div>
      <TabBar />
    </div>
  );
}
