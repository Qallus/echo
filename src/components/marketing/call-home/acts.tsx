"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CalendarCheck, Ear, MessageSquareText, PhoneForwarded, PhoneIncoming, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CARRIERS } from "@/lib/redial/carriers";
import { FEATURES } from "@/lib/redial/features";
import { cn } from "@/lib/utils";
import { Plate, type Art } from "./art";
import { Pinned, seg } from "./pinned";

// Acts 1-3 and 5-9 of the one-call homepage. Act 4 (the code word) is in
// code-word.tsx. Every act is a different way of looking at the same call.

export const START = { href: "/signup", label: "Start free" };
const startClass = "ch-bg-ink ch-dark hover:bg-white";

// ---------------------------------------------------------------- 1 Ring --
// The kitchen and the phone on its counter share one 16:9 stage. The camera
// eases in, then dives toward the phone and centres it. At the right size a
// phone drawn in markup appears exactly on top of the photographed one (same
// tilt, turn and perspective), the photo's phone fades out underneath, and the
// drawn phone lifts and turns upright to face the visitor. Ara's next step
// plays on its screen; then the camera flies through the screen, which is the
// canvas colour of act 2.
const CALLER = { number: "(480) 555-0126", place: "Scottsdale, AZ" };
const REASON = "Confirming your cleaning on Thursday at 9:00 AM.";
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// The photographed phone's pose, fitted to its four glass corners in
// phone.webp. Lengths are in stage heights, measured from the zoom anchor
// (65% across, 80% down the stage); angles in degrees.
const POSE = { rotX: 81.27, rotZ: 28.95, scale: 0.2757, x: 0.0122, y: -0.0176, persp: 2.414, span: 0.248 };

type Box = { aimX: number; aimY: number; w: number; h: number; stageH: number };

export function RingAct({ art }: { art: Art }) {
  return (
    <Pinned span={3} label="Your phone rings" status={(p) => (p < 0.16 ? "Incoming" : "Ara answering")}>
      {(p, still) => <RingStage art={art} p={p} still={still} />}
    </Pinned>
  );
}

function RingStage({ art, p, still }: { art: Art; p: number; still: boolean }) {
  // Where the phone sits relative to the centre of the screen, and how big
  // things are, so the dive and the handoff line up on any screen size.
  const stageRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  useEffect(() => {
    const el = stageRef.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    const ro = new ResizeObserver(() => {
      const s = el.getBoundingClientRect();
      const b = parent.getBoundingClientRect();
      setBox({
        aimX: b.width / 2 - (s.left - b.left + 0.65 * s.width),
        aimY: b.height / 2 - (s.top - b.top + 0.8 * s.height),
        w: b.width, h: b.height, stageH: s.height,
      });
    });
    ro.observe(parent);
    return () => ro.disconnect();
  }, []);

  // With reduced motion: the answered hero, no dive.
  const push = still ? 0.4 : seg(p, 0.04, 0.2);
  const dive = still ? 0 : ease(seg(p, 0.2, 0.44));
  const handoff = still ? 0 : seg(p, 0.44, 0.48); // drawn phone fades in on the photo's phone
  const turn = still ? 0 : seg(p, 0.48, 0.62); // and turns upright
  const through = still ? 0 : seg(p, 0.87, 1) ** 2;
  const answered = still || p >= 0.16;
  const ringing = !still && !answered;
  const copy = still ? 1 : 1 - seg(p, 0.16, 0.26);

  // Zoom until the phone spans most of the screen width.
  const mobile = (box?.w ?? 1024) < 768;
  const base = 1.02 + 0.3 * push;
  const end = box ? Math.max(1.6, ((mobile ? 0.92 : 0.6) * box.w) / (POSE.span * box.stageH)) : 4;
  const scale = lerp(base, end, dive);
  const L = end * (box?.stageH ?? 800); // one stage height, zoomed, in px
  // Centre the phone, unless that would lift the photo's bottom edge into view
  // (phones): then it stops a little lower.
  const lift = box ? Math.max(0, box.h / 2 - 0.2 * box.stageH * end + 2) : 0;

  return (
    <>
      {/* Back to front: room with its phone, dust, copy, caller card, near objects. */}
      <div ref={stageRef} className="absolute top-0 left-1/2 aspect-video h-full min-w-full ch-stage-x">
        <div className="absolute inset-0 ch-o-phone will-change-transform"
          style={{ transform: `translate(${(box?.aimX ?? 0) * dive}px, ${((box?.aimY ?? 0) + lift) * dive}px) scale(${scale})`, filter: turn ? `blur(${6 * turn}px)` : undefined }}>
          <Plate art={art} name="kitchen" priority />
          <div className={cn("absolute inset-0", p < 0.04 && ringing && "ch-buzz")} style={{ opacity: 1 - seg(p, 0.48, 0.5) }}>
            <Plate art={art} name="phone" priority />
          </div>
          <span className={cn("ch-glow bg-sky-100/40 blur-xl", ringing ? "animate-pulse" : "opacity-40")} style={{ opacity: ringing ? undefined : 0.4 * (1 - dive) }} />
          <div className="ch-card-spot" style={{ opacity: 1 - seg(p, 0.2, 0.28) }}>
            <CallerCard answered={answered} />
          </div>
        </div>
        <div className="absolute inset-0 opacity-70 will-change-transform" style={{ transform: `translate3d(${-2 * p}%, ${-3 * p}%, 0)` }}>
          <Plate art={art} name="dust" />
        </div>
      </div>
      {/* The room dims behind the phone, then is gone by the time we're through it. */}
      <div className="pointer-events-none absolute inset-0 ch-canvas" style={{ opacity: 0.55 * turn + 0.45 * seg(p, 0.87, 0.94) }} />
      <div className="absolute inset-y-0 left-0 hidden ch-w62 ch-scrim-hero md:block" style={{ opacity: copy }} />
      <div className="absolute inset-x-0 top-0 ch-h58 ch-topfade md:hidden" style={{ opacity: copy }} />

      <div className={cn("relative z-10 mx-auto flex h-full max-w-6xl flex-col px-5 pt-16 sm:px-6 md:justify-center md:pt-0", copy < 0.05 && "pointer-events-none")}
        style={{ opacity: copy, transform: `translateY(${-24 * (1 - copy)}px)` }}>
        <div className="max-w-xl">
          <h1 className="ch-display text-4xl ch-lh105 font-medium text-balance sm:text-6xl">Your phone rings. Ara answers first.</h1>
          <p className="mt-4 max-w-md text-base ch-ink85 sm:mt-5 sm:text-lg">
            Redial screens every call, stops likely scams, and puts through the people who matter.
          </p>
          <Button size="lg" nativeButton={false} render={<Link href={START.href} />} className={cn("mt-6 sm:mt-8", startClass)}>{START.label}</Button>
        </div>
      </div>

      {!still && box && handoff > 0 && (() => {
        // From the photo's pose to upright: the tilt comes up first, the turn follows.
        const oh = box.h * (mobile ? 0.68 : 0.78);
        const tx = ease(seg(turn, 0, 0.85));
        const tz = ease(seg(turn, 0.15, 1));
        const ts = ease(turn);
        const pose = [
          `translate(-50%, -50%)`,
          `translate(${lerp(POSE.x * L, 0, ts)}px, ${lerp(POSE.y * L + lift, mobile ? 0.07 * box.h : 0, ts)}px)`,
          `perspective(${lerp(POSE.persp * L, 1600, ts)}px)`,
          `rotateX(${lerp(POSE.rotX, 0, tx)}deg)`,
          `rotateZ(${lerp(POSE.rotZ, 0, tz)}deg)`,
          `scale(${lerp((POSE.scale * L) / oh, 1, ts) * (1 + 9 * through)})`,
        ].join(" ");
        return <PhoneScreen p={p} pose={pose} shown={handoff} glass={1 - seg(turn, 0.15, 0.55)} />;
      })()}

      <div className="pointer-events-none absolute inset-0 z-30 will-change-transform" style={{ transform: `translate3d(${-4 * push}%, ${12 * push}%, 0) scale(${1 + 0.1 * push})`, opacity: 1 - push }}>
        <Plate art={art} name="front" />
      </div>
    </>
  );
}

// What the phone on the counter is showing, as real markup.
function CallerCard({ answered }: { answered: boolean }) {
  return (
    <div className="rounded-2xl border border-white/10 ch-bg-card p-3.5 text-white ch-sh backdrop-blur">
      {answered ? (
        <>
          <p className="ch-t11 font-medium ch-blue3">Redial picked up</p>
          <p className="mt-1 text-base font-semibold">Ara is answering</p>
          <p className="text-xs text-white/60">Unknown · {CALLER.place}</p>
          <Wave className="mt-3 h-6 w-full ch-blue" />
          <p className="mt-2 ch-t11 text-white/50">Your phone stays quiet</p>
        </>
      ) : (
        <>
          <p className="flex items-center gap-1.5 ch-t11 font-medium text-white/60"><PhoneIncoming className="size-3.5" /> Incoming call</p>
          <p className="mt-1 text-base font-semibold">Unknown</p>
          <p className="text-xs text-white/60">{CALLER.number} · {CALLER.place}</p>
        </>
      )}
    </div>
  );
}

// The drawn phone. RingStage poses it; here its screen wakes, shows Ara's
// next step, swipes to the result, and dissolves as the camera goes through.
function PhoneScreen({ p, pose, shown, glass }: { p: number; pose: string; shown: number; glass: number }) {
  const heard = seg(p, 0.6, 0.64);
  const who = seg(p, 0.64, 0.68);
  const reason = REASON.slice(0, Math.round(REASON.length * seg(p, 0.67, 0.74)));
  const controls = seg(p, 0.73, 0.76);
  const pressed = seg(p, 0.77, 0.79) * (1 - seg(p, 0.8, 0.81));
  const swipe = ease(seg(p, 0.8, 0.85)); // slide 1 out, slide 2 in
  const fade = 1 - seg(p, 0.93, 0.97); // slide 2 dissolves as we pass through
  const capA = seg(p, 0.64, 0.68) * (1 - seg(p, 0.77, 0.79));
  const capB = seg(p, 0.83, 0.86) * (1 - seg(p, 0.89, 0.91));
  return (
    <>
      <div className="pointer-events-none absolute inset-x-0 top-16 z-20 px-5 text-center ch-cap">
        <div className="grid">
          <div className="col-start-1 row-start-1" style={{ opacity: capA }} aria-hidden={capA < 0.5}>
            <p className="ch-display text-2xl leading-tight font-medium sm:text-4xl">Ara tells you who it is, and why.</p>
            <p className="mt-2 hidden text-base ch-soft md:block">Listen in, take over, or let her handle it.</p>
          </div>
          <div className="col-start-1 row-start-1" style={{ opacity: capB }} aria-hidden={capB < 0.5}>
            <p className="ch-display text-2xl leading-tight font-medium sm:text-4xl">Or let her handle it.</p>
            <p className="mt-2 hidden text-base ch-soft md:block">The message is saved and the date goes on your calendar.</p>
          </div>
        </div>
      </div>

      {/* Starts exactly on the photo's phone, then turns up to face you. */}
      <div className="pointer-events-none absolute z-20 ch-phone will-change-transform" style={{ opacity: shown, transform: pose }}>
        <div className="relative h-full ch-phone-screen ch-canvas text-white">
          <span className="absolute top-3 left-1/2 z-10 h-5 w-20 -translate-x-1/2 rounded-full bg-black" />
          {/* The glass as it looks in the photo (screen off), until the screen wakes. */}
          <div className="absolute inset-0 z-20 ch-glass" style={{ opacity: glass }} />

          {/* Slide 1: Ara on the call. */}
          <div className="absolute inset-0 flex flex-col px-4 pt-11 pb-5" style={{ transform: `translateX(${-100 * swipe}%)`, opacity: 1 - swipe }}>
            <p className="flex items-center gap-2 ch-t11 font-medium ch-blue3"><span className="size-2 animate-pulse rounded-full ch-bg-blue" /> Ara is on the call · 0:24</p>
            <p className="mt-1 ch-t11 text-white/50">{CALLER.number} · {CALLER.place}</p>

            <div className="mt-4 space-y-1.5 text-xs leading-snug" style={{ opacity: heard }}>
              <p><span className="ch-blue2">Ara:</span> <span className="text-white/80">Who&apos;s calling?</span></p>
              <p><span className="text-white/50">Caller:</span> <span className="text-white/80">Hi, it&apos;s Dana from Desert Sky Dental.</span></p>
            </div>

            <div className="mt-4" style={{ opacity: who, transform: `translateY(${8 * (1 - who)}px)` }}>
              <p className="ch-t11 text-white/50">Ara says it&apos;s</p>
              <p className="text-2xl font-semibold">Dana</p>
              <p className="text-sm text-white/70">Desert Sky Dental</p>
            </div>

            <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-3" style={{ minHeight: "5.25rem" }}>
              <p className="ch-t11 text-white/50">Why she&apos;s calling</p>
              <p className="mt-1 text-sm leading-snug">{reason}</p>
            </div>

            <div className="mt-auto grid grid-cols-3 gap-2 pt-4 text-center ch-t11 text-white/80" style={{ opacity: controls }}>
              {[FEATURES.insider.action, FEATURES.gavel.action, FEATURES.directory.action].map((a) => (
                <span key={a} className="rounded-xl border border-white/10 bg-white/5 px-1 py-2.5">{a}</span>
              ))}
              <span className="col-span-3 rounded-xl ch-bg-blue py-2.5 text-sm font-semibold text-white" style={{ transform: `scale(${1 - 0.05 * pressed})`, filter: `brightness(${1 - 0.2 * pressed})` }}>
                Let Ara handle it
              </span>
            </div>
          </div>

          {/* Slide 2: Ara handled it. The camera flies through this one. */}
          <div className="absolute inset-0 flex flex-col px-4 pt-11 pb-5" style={{ transform: `translateX(${100 * (1 - swipe)}%)`, opacity: swipe * fade }}>
            <p className="flex items-center gap-2 ch-t11 font-medium text-emerald-300"><CalendarCheck className="size-3.5" /> Ara handled it · 0:48</p>
            <p className="mt-4 text-2xl font-semibold">Message saved</p>
            <p className="text-sm text-white/70">Dana · Desert Sky Dental</p>
            <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-3">
              <p className="ch-t11 text-white/50">Summary</p>
              <p className="mt-1 text-sm leading-snug">Dana confirmed your cleaning for Thursday at 9:00 AM.</p>
            </div>
            <div className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              <CalendarCheck className="size-4 shrink-0" /> Cleaning, Thursday 9:00 AM · added to calendar
            </div>
            <p className="mt-auto text-center ch-t11 text-white/50">Your phone stayed quiet.</p>
          </div>
        </div>
      </div>
    </>
  );
}

// A small live waveform, drawn with CSS so it costs nothing.
function Wave({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center justify-center ch-gap3", className)} aria-hidden>
      {Array.from({ length: 18 }, (_, i) => (
        <span key={i} className="ch-wave ch-w3 rounded-full bg-current" style={{ height: `${30 + ((i * 37) % 60)}%`, animationDelay: `${(i % 6) * 90}ms` }} />
      ))}
    </div>
  );
}

// --------------------------------------------------------------- 2 Noise --
const CALLERS = [
  { name: "Unknown", number: "(602) 555-0118", place: "Phoenix, AZ", was: "Spam" },
  { name: "Unknown", number: "(480) 555-0193", place: "Chandler, AZ", was: "A new client" },
  { name: "Spam likely", number: "(888) 555-0147", place: "Toll free", was: "Spam" },
  { name: "Unknown", number: "(520) 555-0161", place: "Tucson, AZ", was: "Your kid's school" },
  { name: "Unknown", number: "(623) 555-0177", place: "Glendale, AZ", was: "The pharmacy" },
];

export function NoiseAct() {
  return (
    <Pinned span={1} label="Every call rings the same" status="Incoming" className="ch-canvas">
      {(p) => {
        const reveal = seg(p, 0.78, 0.92);
        return (
          <div className="mx-auto grid h-full max-w-6xl items-center gap-8 px-5 sm:px-6 ch-cols-2">
            <div className="pt-14 md:pt-0">
              <h2 className="ch-display text-4xl leading-tight font-medium sm:text-5xl">Every call rings the same.</h2>
              <p className="mt-4 max-w-md text-lg ch-soft">Spam? A new client? Your kid&apos;s school? You can&apos;t tell until you pick up.</p>
            </div>
            <ol className="relative mx-auto ch-h19 w-full max-w-sm">
              {CALLERS.map((c, i) => {
                const t = seg(p, 0.05 + i * 0.13, 0.15 + i * 0.13);
                const depth = CALLERS.length - 1 - i;
                return (
                  <li key={c.number} className="absolute inset-x-0 top-0 rounded-2xl border border-white/10 ch-surface p-4 ch-sh"
                    style={{ opacity: t, transform: `translateY(${(1 - t) * -40 + i * 52}px) scale(${1 - depth * 0.015})`, zIndex: i }}>
                    <div className="flex items-center gap-3">
                      <span className="flex size-9 items-center justify-center rounded-full bg-white/5"><UserRound className="size-4 ch-soft" /></span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">{c.name}</p>
                        <p className="truncate text-xs ch-soft">{c.number} · {c.place}</p>
                      </div>
                      <span className="ml-auto shrink-0 rounded-full ch-bg-ink px-2 py-0.5 ch-t11 font-medium whitespace-nowrap ch-dark" style={{ opacity: reveal }}>{c.was}</span>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        );
      }}
    </Pinned>
  );
}

// -------------------------------------------------------------- 3 Answer --
type Line = { who: "Ara" | "Caller" | "You"; text: string; at: number };
const ANSWER: Line[] = [
  { who: "Ara", text: "Hi, you've reached Ruth's phone. This is Ara, her assistant. Who's calling?", at: 0.06 },
  { who: "Caller", text: "Hi, it's Dana from Desert Sky Dental. Just confirming Ruth's cleaning on Thursday.", at: 0.3 },
  { who: "Ara", text: "Thanks, Dana. I'll let her know. Is 9:00 AM still the time?", at: 0.52 },
  { who: "Caller", text: "Yes, 9:00. Thank you!", at: 0.7 },
];

export function AnswerAct() {
  return (
    <Pinned span={1.2} label="Ara answers first" status="Ara answering" className="ch-canvas">
      {(p) => (
        <div className="mx-auto grid h-full max-w-6xl content-center gap-8 px-5 sm:px-6 ch-cols-a md:items-center">
          <div className="pt-12 md:order-2 md:pt-0 md:pl-8">
            <h2 className="ch-display text-4xl leading-tight font-medium sm:text-5xl">Ara answers first.</h2>
            <p className="mt-4 max-w-md text-lg ch-soft">
              She finds out who&apos;s calling and why, puts the important ones through and takes a message for the rest.
            </p>
          </div>
          <div className="rounded-3xl border border-white/10 ch-surface p-5 md:order-1">
            <div className="mb-4 flex items-center gap-2 text-xs ch-soft">
              <Wave className="h-4 w-14 ch-blue" /> Live transcript
            </div>
            <Transcript lines={ANSWER} p={p} />
            <div className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200 transition-opacity duration-500"
              style={{ opacity: seg(p, 0.85, 0.95) }}>
              <CalendarCheck className="size-4" /> Message saved: cleaning Thursday at 9:00 AM
            </div>
          </div>
        </div>
      )}
    </Pinned>
  );
}

// Lines type themselves out between their start and the next line's start.
export function Transcript({ lines, p, end = 0.88, render }: {
  lines: Line[]; p: number; end?: number; render?: (l: Line, text: string) => React.ReactNode;
}) {
  return (
    <ol className="space-y-3">
      {lines.map((l, i) => {
        const next = lines[i + 1]?.at ?? end;
        const t = seg(p, l.at, l.at + (next - l.at) * 0.75);
        const text = l.text.slice(0, Math.round(l.text.length * t));
        if (p < l.at || !text) return null;
        return (
          <li key={i} className={cn("flex gap-3 text-sm leading-relaxed", l.who === "Ara" ? "ch-ink" : "ch-ink2")}>
            <span className={cn("w-14 shrink-0 text-xs leading-6 font-medium", l.who === "Ara" ? "ch-blue2" : "ch-soft")}>{l.who}</span>
            <span>{render ? render(l, text) : text}</span>
          </li>
        );
      })}
    </ol>
  );
}

// ------------------------------------------------------------- 5 Silence --
// Authored silence: a wipe to the quiet room and one line. Not dead scroll.
export function SilenceAct({ art }: { art: Art }) {
  return (
    <Pinned span={0.8} label="Her phone never rang" status="Quiet" className="ch-canvas">
      {(p, still) => {
        const wipe = still ? 1 : seg(p, 0, 0.55);
        return (
          <>
            <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - wipe * 100}% 0 0)` }}>
              <Plate art={art} name="living-night" focus="35% 50%" />
              <div className="absolute inset-0 ch-scrim-silence" />
            </div>
            <div className="relative mx-auto flex h-full max-w-6xl items-end px-5 ch-pb14 sm:px-6">
              <p className="ch-display text-4xl font-medium sm:text-6xl" style={{ opacity: still ? 1 : seg(p, 0.5, 0.75) }}>
                Ruth&apos;s phone never rang.
              </p>
            </div>
          </>
        );
      }}
    </Pinned>
  );
}

// ------------------------------------------------------------- 6 Control --
const CONTROLS = [
  { key: "insider", icon: Ear, say: "You're listening. The caller can't hear you.", line: "Caller: \"…and we'd need it by Friday.\"" },
  { key: "audible", icon: MessageSquareText, say: "You typed: \"Ask if Monday works instead.\"", line: "Ara: \"Would Monday work for you?\"" },
  { key: "gavel", icon: UserRound, say: "Ara steps out. You're talking to the caller now.", line: "You: \"Hi, it's Ruth. Monday's perfect.\"" },
  { key: "directory", icon: PhoneForwarded, say: "Ara connects the caller to Mike's line.", line: "Ara: \"I'll put you through to Mike now.\"" },
] as const;

export function ControlAct() {
  const [on, setOn] = useState(0);
  const c = CONTROLS[on];
  const f = FEATURES[c.key];
  return (
    <section aria-label="You're in control" data-call-status="Ara answering" className="ch-canvas2 py-24 sm:py-32">
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 sm:px-6 ch-cols-2">
        <div>
          <h2 className="ch-display text-4xl leading-tight font-medium sm:text-5xl">Step in whenever you want.</h2>
          <p className="mt-4 max-w-md text-lg ch-soft">Every call Ara takes is live on your phone and on the web. Try it.</p>
          <div className="mt-8 grid grid-cols-2 gap-2 sm:max-w-md" role="group" aria-label="Live call controls">
            {CONTROLS.map((x, i) => {
              const Icon = x.icon;
              return (
                <button key={x.key} type="button" aria-pressed={on === i} onClick={() => setOn(i)}
                  className={cn("flex min-h-12 items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm font-medium transition-colors",
                    on === i ? "ch-btn-on" : "border-white/10 ch-btn-off")}>
                  <Icon className="size-4 shrink-0" /> {FEATURES[x.key].action}
                </button>
              );
            })}
          </div>
        </div>
        <div className="rounded-3xl border border-white/10 ch-surface p-6" aria-live="polite">
          <div className="flex items-center gap-2 text-xs ch-soft"><Wave className="h-4 w-14 ch-blue" /> Ara is on a call · 1:42</div>
          <p className="mt-5 text-sm ch-soft">{f.action}</p>
          <p className="mt-1 text-lg font-medium">{f.detail}</p>
          <div className="mt-5 rounded-xl border border-white/10 bg-black/20 p-4 text-sm">
            <p className="ch-ink2">{c.line}</p>
            <p className="mt-2 text-xs ch-soft">{c.say}</p>
          </div>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- 7 Ease --
export function EaseAct() {
  const names = CARRIERS.filter((c) => c.id !== "other").map((c) => c.label);
  return (
    <Pinned span={0.9} label="Keep your number" status="Quiet" className="ch-canvas">
      {(p, still) => (
        <div className="flex h-full flex-col justify-center gap-10">
          <div className="mx-auto w-full max-w-6xl px-5 sm:px-6">
            <h2 className="ch-display text-4xl leading-tight font-medium sm:text-5xl">Keep your number.</h2>
            <p className="mt-4 max-w-lg text-lg ch-soft">
              Redial works with the phone and carrier you already have. Calls forward to Ara when you don&apos;t pick up, or before your phone rings at all.
            </p>
            <Link href="/compatibility" className="mt-4 inline-block text-sm ch-ink underline underline-offset-4 hover:text-white">Check your carrier</Link>
          </div>
          <div className={cn(still ? "flex flex-wrap gap-3 px-5" : "overflow-hidden")}>
            <ul className={cn("flex gap-3", still ? "flex-wrap" : "w-max ch-padtrack will-change-transform")}
              style={still ? undefined : { transform: `translateX(calc(${-p} * (100% - 100vw + 3rem)))` }}>
              {names.map((n) => (
                <li key={n} className="rounded-2xl border border-white/10 ch-surface px-6 py-5 text-lg font-medium whitespace-nowrap">{n}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </Pinned>
  );
}

// --------------------------------------------------------------- 8 Order --
const SUMMARY = "Dana from Desert Sky Dental confirmed Ruth's cleaning for Thursday at 9:00 AM.";
const ACTIONS = ["Cleaning, Thursday 9:00 AM (added to calendar)", "Call Dana back if 9:00 stops working"];

export function OrderAct() {
  return (
    <Pinned span={1.2} label="Every call becomes notes" status="Quiet" className="ch-canvas2">
      {(p) => {
        const flat = seg(p, 0.1, 0.35);
        return (
          <div className="mx-auto grid h-full max-w-6xl content-center gap-8 px-5 sm:px-6 ch-cols-2 md:items-center">
            <div className="pt-12 md:pt-0">
              <h2 className="ch-display text-4xl leading-tight font-medium sm:text-5xl">Every call becomes notes.</h2>
              <p className="mt-4 max-w-md text-lg ch-soft">
                Calls and meetings turn into transcripts, summaries and action items you can search and ask about.
              </p>
            </div>
            <div className="ch-minh22 rounded-3xl border border-white/10 ch-surface p-6">
              <div className="flex h-14 items-center ch-gap3 ch-blue" aria-hidden>
                {Array.from({ length: 40 }, (_, i) => (
                  <span key={i} className="ch-w3 rounded-full bg-current" style={{ height: `${(1 - flat) * (25 + ((i * 53) % 75)) + flat * 6}%`, opacity: 1 - flat * 0.6 }} />
                ))}
              </div>
              <div className="mt-4 space-y-1.5" style={{ opacity: seg(p, 0.3, 0.45) }}>
                <p className="text-xs ch-soft">Transcript</p>
                {ANSWER.slice(0, 3).map((l, i) => (
                  <p key={i} className="truncate text-sm ch-ink2"><span className="ch-blue2">{l.who}:</span> {l.text}</p>
                ))}
              </div>
              <div className="mt-5" style={{ opacity: seg(p, 0.5, 0.65), transform: `translateY(${(1 - seg(p, 0.5, 0.65)) * 12}px)` }}>
                <p className="text-xs ch-soft">Summary</p>
                <p className="mt-1 text-sm">{SUMMARY}</p>
              </div>
              <ul className="mt-5 space-y-2">
                {ACTIONS.map((a, i) => {
                  const t = seg(p, 0.7 + i * 0.1, 0.8 + i * 0.1);
                  return (
                    <li key={a} className="flex items-center gap-2 text-sm" style={{ opacity: t, transform: `translateY(${(1 - t) * 10}px)` }}>
                      <span className="size-4 rounded border border-white/30" /> {a}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        );
      }}
    </Pinned>
  );
}

// --------------------------------------------------------------- 9 Close --
export function CloseAct({ art }: { art: Art }) {
  return (
    <section aria-label="Start free" data-call-status="Quiet" className="relative flex ch-minscreen items-center overflow-hidden">
      <Plate art={art} name="kitchen-night" focus="70% 50%" />
      <div className="absolute inset-0 ch-scrim-close" />
      <div className="relative mx-auto w-full max-w-6xl px-5 py-24 sm:px-6">
        <h2 className="ch-display max-w-2xl text-5xl ch-lh105 font-medium sm:text-7xl">Let Ara take the next call.</h2>
        <Button size="lg" nativeButton={false} render={<Link href={START.href} />} className={cn("mt-8", startClass)}>{START.label}</Button>
        <p className="mt-4 text-sm ch-soft">Set up takes a few minutes, and you keep your number.</p>
        <p className="mt-6 flex gap-5 text-sm">
          <Link href="/pricing" className="underline underline-offset-4 hover:text-white">Pricing</Link>
          <Link href="/redial/business" className="underline underline-offset-4 hover:text-white">For business</Link>
          <Link href="/protect" className="underline underline-offset-4 hover:text-white">Scam protection</Link>
        </p>
      </div>
    </section>
  );
}
