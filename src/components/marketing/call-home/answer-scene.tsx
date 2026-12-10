"use client";

import { useEffect, useRef, useState } from "react";
import { Bot, CalendarCheck, PhoneForwarded, PhoneOff, Pill, User } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { StatusBar, TabBar } from "./app-screen";
import { Plate, type Art } from "./art";
import { seg } from "./pinned";

// Act 3: Ruth walks up to her phone, picks it up, and the camera pushes past
// her shoulder into the screen, where the calls Ara handled are waiting.
// Four photographs: the walk-up (answer-approach), the room behind her
// (answer-room), Ruth holding the phone (answer-hold, made on a green screen
// that was then cleaned to black) and out-of-focus leaves in front
// (answer-leaves). The real Redial screen is pinned onto the phone's screen
// with a perspective transform.

// The phone screen's corners in answer-hold, as fractions of the image:
// top left, top right, bottom right, bottom left.
const QUAD = [[0.5982, 0.3144], [0.6897, 0.3209], [0.6743, 0.7065], [0.5798, 0.6935]] as const;
const PHONE = { x: 0.635, y: 0.51 }; // its centre: the zoom's target
const COUNTER = { x: 0.49, y: 0.77 }; // the phone on the counter in the walk-up
const SCREEN = { w: 294, h: 640 };

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

// Lays a w x h box onto four points (CSS matrix3d, origin top left).
function onto(w: number, h: number, q: number[][]) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / den, k = (dx1 * dy3 - dx3 * dy1) / den;
  const a = x1 - x0 + g * x1, b = x3 - x0 + k * x3, d = y1 - y0 + g * y1, e = y3 - y0 + k * y3;
  return `matrix3d(${a / w},${d / w},0,${g / w},${b / h},${e / h},0,${k / h},0,0,1,0,${x0},${y0},0,1)`;
}

type Box = { w: number; h: number };

// A 16:9 stage that covers the box, slid sideways so `fx` stays in view.
function stage(box: Box, fx: number) {
  const H = Math.max(box.h, (box.w * 9) / 16), W = (H * 16) / 9;
  const x = Math.min(0, Math.max(box.w - W, box.w / 2 - fx * W));
  return { W, H, x, y: (box.h - H) / 2 };
}

export function AnswerScene({ art, p, still }: { art: Art; p: number; still: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const q = still ? 0.9 : p;
  const mobile = (box?.w ?? 1024) < 768;
  const walk = seg(q, 0, 0.3); // pushing in on the walk-up
  const cut = still ? 1 : seg(q, 0.26, 0.34); // to over her shoulder
  const z = 1 + (mobile ? 1.15 : 1.22) * ease(seg(q, 0.34, 0.86)); // into the screen
  const capB = seg(q, 0.42, 0.5);

  return (
    <div ref={ref} className="absolute inset-0 overflow-hidden">
      {box && <Layers art={art} box={box} q={q} walk={walk} cut={cut} z={z} />}
      <div className="absolute inset-x-0 bottom-0 ch-h58 ch-botfade" />
      <div className="absolute inset-x-0 bottom-0 z-10 mx-auto max-w-6xl px-5 pb-8 sm:px-6 md:pb-14">
        <div className="grid max-w-md">
          <div className="col-start-1 row-start-1" style={{ opacity: 1 - capB }} aria-hidden={capB > 0.5}>
            <h2 className="ch-display text-4xl leading-tight font-medium sm:text-5xl">Ara answers first.</h2>
            <p className="mt-3 text-base ch-soft sm:text-lg">
              She finds out who&apos;s calling and why, puts the important ones through and takes a message for the rest.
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

function Layers({ art, box, q, walk, cut, z }: { art: Art; box: Box; q: number; walk: number; cut: number; z: number }) {
  const a = stage(box, 0.42);
  const s = stage(box, PHONE.x);
  const at = (st: ReturnType<typeof stage>, scale: number, o: { x: number; y: number }, extra = "") => ({
    left: st.x, top: st.y, width: st.W, height: st.H,
    transformOrigin: `${o.x * st.W}px ${o.y * st.H}px`,
    transform: `${extra} scale(${scale})`,
  });
  // The screen's corners, a hair outside the photo's own screen.
  const cx = PHONE.x * s.W, cy = PHONE.y * s.H;
  const quad = QUAD.map(([x, y]) => [cx + (x * s.W - cx) * 1.004, cy + (y * s.H - cy) * 1.002]);
  const zr = 1.06 + (z - 1) * 0.4, zl = 1 + (z - 1) * 2.4;

  return (
    <>
      {/* Over her shoulder: room, Ruth with the phone, its screen, leaves. */}
      <div className="absolute" style={{ ...at(s, zr, PHONE), opacity: cut, filter: "blur(5px)" }}>
        <Plate art={art} name="answer-room" eager />
      </div>
      <div className="absolute will-change-transform" style={{ ...at(s, z, PHONE), opacity: cut }}>
        <Plate art={art} name="answer-hold" eager />
        <div aria-hidden className="absolute top-0 left-0 overflow-hidden" style={{ width: SCREEN.w, height: SCREEN.h, transformOrigin: "0 0", transform: onto(SCREEN.w, SCREEN.h, quad), borderRadius: 28 }}>
          <Screen q={q} />
        </div>
      </div>
      <div className="pointer-events-none absolute" style={{ ...at(s, zl, PHONE), opacity: cut * (1 - seg(q, 0.62, 0.8)), filter: "blur(3px)" }}>
        <Plate art={art} name="answer-leaves" eager />
      </div>
      {/* The walk-up, pushing in on the phone on the counter. */}
      <div className="absolute" style={{ ...at(a, 1 + 0.22 * ease(walk), COUNTER), opacity: 1 - cut }}>
        <Plate art={art} name="answer-approach" eager />
      </div>
    </>
  );
}

// What Ruth sees: the calls Ara handled while she was busy, then Ask.
const LOG = [
  { at: 0.4, who: "Dana, Desert Sky Dental", tag: "Message", Icon: CalendarCheck, note: "Cleaning Thursday 9:00 AM · added to calendar" },
  { at: 0.47, who: "Katie", tag: "Put through", Icon: PhoneForwarded, note: "Your daughter. Ara connected her right away." },
  { at: 0.54, who: "Pharmacy", tag: "Message", Icon: Pill, note: "Your refill is ready for pickup." },
  { at: 0.61, who: "(602) 555-0118", tag: "Ended", Icon: PhoneOff, note: "Spam. Ended without ringing you." },
];

function Screen({ q }: { q: number }) {
  const ask = seg(q, 0.7, 0.74), reply = seg(q, 0.76, 0.86);
  const answer = "Pick up your refill. Your cleaning is Thursday at 9:00, already on your calendar.";
  return (
    <div className="dark flex h-full flex-col bg-background text-foreground">
      <StatusBar />
      <div className="flex shrink-0 items-center gap-1.5 border-b px-4 py-2.5">
        <span className="text-xs font-semibold">Today</span>
        <span className="ml-auto text-[11px] text-muted-foreground">Handled by Ara</span>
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
