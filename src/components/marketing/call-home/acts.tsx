"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, Ear, MessageSquareText, PhoneForwarded, PhoneIncoming, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CARRIERS } from "@/lib/redial/carriers";
import { FEATURES } from "@/lib/redial/features";
import { cn } from "@/lib/utils";
import { AnswerScene } from "./answer-scene";
import { AppScreen, CALLER } from "./app-screen";
import { Plate, type Art } from "./art";
import { PhoneScene, type ScreenState, type StageBox } from "./phone-3d";
import { Pinned, seg } from "./pinned";

// Acts 1-3 and 5-9 of the one-call homepage. Act 4 (the code word) is in
// code-word.tsx. Every act is a different way of looking at the same call.

export const START = { href: "/signup", label: "Start free" };
const startClass = "ch-bg-ink ch-dark hover:bg-white";

// ---------------------------------------------------------------- 1 Ring --
// The kitchen photo, the phone on its counter and the headline. As the visitor
// scrolls, a 3D shot takes over on an identical frame (phone-3d.tsx): the
// camera rises up, over and around the phone and comes down onto its screen,
// in portrait. There the drawn screen takes over, plays Ara's next step,
// swipes to the result, and the camera flies through it into act 2.

export function RingAct({ art }: { art: Art }) {
  return (
    <Pinned span={3} label="Your phone rings" status={(p) => (p < 0.05 ? "Incoming" : "Ara answering")}>
      {(p, still) => <RingStage art={art} p={p} still={still} />}
    </Pinned>
  );
}

function RingStage({ art, p, still }: { art: Art; p: number; still: boolean }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<StageBox | null>(null);
  const [gl, setGl] = useState<boolean | null>(null); // 3D ready, failed, or loading
  useEffect(() => {
    const el = stageRef.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    const ro = new ResizeObserver(() => {
      const s = el.getBoundingClientRect();
      const b = parent.getBoundingClientRect();
      setBox({ w: b.width, h: b.height, stageW: s.width, stageH: s.height, stageLeft: s.left - b.left });
    });
    ro.observe(parent);
    return () => ro.disconnect();
  }, []);

  const mobile = (box?.w ?? 1024) < 768;
  const answered = still || p >= 0.05;
  const ringing = !still && !answered;
  const copy = still ? 1 : 1 - seg(p, 0.08, 0.16);
  const flight = still ? 0 : seg(p, 0.13, 0.55); // the camera move
  const in3d = !still && gl === true && p >= 0.12;
  const handoff = still ? 0 : seg(p, 0.55, 0.575); // drawn screen takes over
  const through = still ? 0 : seg(p, 0.87, 1) ** 2;
  // On the way down the phone lights with Ara's notifications, then opens the app.
  const screen: ScreenState = {
    lit: seg(p, 0.12, 0.15),
    notes: [seg(p, 0.13, 0.17), seg(p, 0.22, 0.26), seg(p, 0.31, 0.35)],
    app: seg(p, 0.44, 0.48),
    phase: p * 40,
  };
  // Without 3D the photo just dims and the drawn phone fades in.
  const fallback = !still && gl !== true;

  return (
    <>
      {/* Back to front: room with its phone, dust, copy, caller card, near objects. */}
      <div ref={stageRef} className="absolute top-0 left-1/2 aspect-video h-full min-w-full ch-stage-x">
        <Plate art={art} name="kitchen" priority />
        <div className={cn("absolute inset-0", p < 0.04 && ringing && "ch-buzz")}>
          <Plate art={art} name="phone" priority />
        </div>
        <span className={cn("ch-glow bg-sky-100/40 blur-xl", ringing ? "animate-pulse" : "opacity-40")} />
        <div className="ch-card-spot" style={{ opacity: 1 - seg(p, 0.1, 0.14) }}>
          <CallerCard answered={answered} />
        </div>
        <div className="absolute inset-0 opacity-70 will-change-transform" style={{ transform: `translate3d(${-2 * p}%, ${-3 * p}%, 0)` }}>
          <Plate art={art} name="dust" />
        </div>
      </div>
      {!still && box && (
        <PhoneScene box={box} t={flight} screen={screen} visible={in3d ? 1 : 0} mobile={mobile}
          endHeight={mobile ? 0.68 : 0.78} endShift={mobile ? 0.14 : 0} onReady={setGl} />
      )}
      {/* Dims behind the drawn phone, and is all that's left once we're through it. */}
      <div className="pointer-events-none absolute inset-0 ch-canvas"
        style={{ opacity: (fallback ? 0.6 * seg(p, 0.4, 0.55) : 0.2 * handoff) + 0.45 * seg(p, 0.87, 0.94) }} />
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

      {!still && box && handoff > 0 && (
        <AppScreen p={p} shown={handoff}
          pose={`translate(-50%, -50%) translateY(${mobile ? 0.07 * box.h : 0}px) scale(${1 + 9 * through})`} />
      )}

      <div className="pointer-events-none absolute inset-0 z-30 will-change-transform"
        style={{ transform: `translate3d(${-4 * seg(p, 0.02, 0.12)}%, ${12 * seg(p, 0.02, 0.12)}%, 0)`, opacity: still ? 1 : 1 - seg(p, 0.02, 0.12) }}>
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
// The calls arrive in a pile, then spread into rows as you scroll. Each one
// is a guess: pick up or ignore. Choosing shows who it really was and what
// Ara would have done. By the end every card shows its answer.
type Caller = { name: string; number: string; place: string; was: string; wanted: boolean; ara: string };
const CALLERS: Caller[] = [
  { name: "Unknown", number: "(602) 555-0118", place: "Phoenix, AZ", was: "Spam", wanted: false, ara: "Ara ends it. Your phone never rings." },
  { name: "Unknown", number: "(480) 555-0193", place: "Chandler, AZ", was: "A new client", wanted: true, ara: "Ara asks why, then puts them through." },
  { name: "Spam likely", number: "(888) 555-0147", place: "Toll free", was: "A sales pitch", wanted: false, ara: "Ara says no thanks and ends it." },
  { name: "Unknown", number: "(520) 555-0161", place: "Tucson, AZ", was: "Your kid's school", wanted: true, ara: "Ara puts the school straight through." },
  { name: "Unknown", number: "(623) 555-0177", place: "Glendale, AZ", was: "The pharmacy", wanted: false, ara: "Ara takes the message: refill ready." },
];
type Choice = "pick" | "ignore";

export function NoiseAct() {
  const [picks, setPicks] = useState<Record<number, Choice>>({});
  return (
    <Pinned span={2} label="Every call rings the same" status="Incoming" className="ch-canvas">
      {(p, still) => <NoiseStage p={still ? 1 : p} still={still} picks={picks} pick={(i, c) => setPicks((x) => ({ ...x, [i]: c }))} />}
    </Pinned>
  );
}

function NoiseStage({ p, still, picks, pick }: { p: number; still: boolean; picks: Record<number, Choice>; pick: (i: number, c: Choice) => void }) {
  const spread = still ? 1 : seg(p, 0.3, 0.48);
  const open = spread > 0.95;
  const reveal = still ? 0 : seg(p, 0.86, 0.94); // shows the answers they skipped
  const chosen = Object.keys(picks).length;
  const wrong = CALLERS.filter((c, i) => picks[i] && (picks[i] === "pick") !== c.wanted).length;
  const done = chosen === CALLERS.length || reveal > 0.5;
  return (
    <div className="mx-auto grid h-full max-w-6xl content-center gap-5 px-5 sm:px-6 ch-cols-2 md:items-center md:gap-8">
      <div className="pt-12 md:pt-0">
        <h2 className="ch-display text-3xl leading-tight font-medium sm:text-5xl">Every call rings the same.</h2>
        <p className="mt-3 max-w-md ch-soft sm:text-lg">
          Spam? A new client? Your kid&apos;s school? You can&apos;t tell until you pick up.
          <span className="ch-ink" style={{ opacity: spread }}> Try it: pick up or ignore each one.</span>
        </p>
        <p className="mt-4 hidden max-w-md text-lg font-medium md:block" style={{ opacity: done ? 1 : 0 }} aria-live="polite">
          {done && (chosen === 0 ? "Ara knew every one of them before your phone rang."
            : wrong === 0 && chosen === CALLERS.length ? "All five right. Ara gets them right too, and your phone stays quiet while she does."
            : "Guessing means missed clients and answered spam. Ara asks first, so you don't have to guess.")}
        </p>
      </div>
      <ol className="dark relative mx-auto w-full max-w-md text-foreground" style={{ height: `calc(${CALLERS.length} * var(--ch-row) + ${CALLERS.length - 1} * 0.5rem)` }}>
        {CALLERS.map((c, i) => {
          const t = still ? 1 : seg(p, 0.03 + i * 0.05, 0.1 + i * 0.05);
          const choice = picks[i];
          const shown = choice ? 1 : reveal;
          const right = choice ? (choice === "pick") === c.wanted : null;
          const depth = CALLERS.length - 1 - i;
          // Piled: each card peeks 10px below the last. Spread: one row each.
          const y = `calc(${(1 - t) * -40}px + ${i} * ((1 - ${spread}) * 10px + ${spread} * (var(--ch-row) + 0.5rem)))`;
          return (
            <li key={c.number} className="absolute inset-x-0 top-0 flex flex-col justify-center rounded-2xl border border-white/10 ch-surface px-3 ch-sh sm:px-4"
              style={{ height: "var(--ch-row)", opacity: t, transform: `translateY(${y}) scale(${1 - depth * 0.02 * (1 - spread)})`, zIndex: i }}>
              <div className="flex items-center gap-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/5"><UserRound className="size-4 ch-soft" /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{shown > 0.5 ? c.was : c.name}</p>
                  <p className="truncate text-xs ch-soft">{c.number} · {c.place}</p>
                </div>
                {choice ? (
                  <span className={cn("flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 ch-t11 font-medium",
                    right ? "bg-emerald-500/15 text-emerald-200" : "bg-red-500/15 text-red-200")}>
                    {right ? <Check className="size-3" /> : <X className="size-3" />}
                    {choice === "pick" ? "Picked up" : "Ignored"}
                  </span>
                ) : (
                  <div className="flex shrink-0 gap-1.5" style={{ opacity: open && reveal < 0.5 ? 1 : 0, pointerEvents: open && reveal < 0.5 ? "auto" : "none" }}>
                    <Button size="xs" variant="outline" tabIndex={open ? 0 : -1} onClick={() => pick(i, "ignore")}>Ignore</Button>
                    <Button size="xs" tabIndex={open ? 0 : -1} onClick={() => pick(i, "pick")}><PhoneIncoming /> Pick up</Button>
                  </div>
                )}
              </div>
              <p className="mt-1 truncate pl-11 text-xs ch-ink2" style={{ opacity: shown * spread }}>{c.ara}</p>
            </li>
          );
        })}
      </ol>
      <p className="text-sm font-medium md:hidden" style={{ opacity: done ? 1 : 0 }}>
        {done && "Ara asks first, so you never have to guess."}
      </p>
    </div>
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

export function AnswerAct({ art }: { art: Art }) {
  return (
    <Pinned span={2.4} label="Ara answers first" status={(p) => (p < 0.4 ? "Ara answering" : "Handled")} className="ch-canvas">
      {(p, still) => <AnswerScene art={art} p={p} still={still} />}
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
        <div className="relative flex h-full flex-col justify-center gap-10">
          <SiriGlow p={still ? 0.5 : p} />
          <div className="relative mx-auto w-full max-w-6xl px-5 sm:px-6">
            <h2 className="ch-display text-4xl leading-tight font-medium sm:text-5xl">Keep your number.</h2>
            <p className="mt-4 max-w-lg text-lg ch-soft">
              Redial works with the phone and carrier you already have. Calls forward to Ara when you don&apos;t pick up, or before your phone rings at all.
            </p>
            <Link href="/compatibility" className="mt-4 inline-block text-sm ch-ink underline underline-offset-4 hover:text-white">Check your carrier</Link>
          </div>
          <div className={cn("relative", still ? "flex flex-wrap gap-3 px-5" : "overflow-hidden")}>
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

// The edge glow a phone shows while its assistant is listening: soft colour
// around the inside of the frame, turning as you scroll, in Redial's neon
// yellow. It sits above the carrier chips, so they slide under it. A mask
// keeps only the edges, so nothing behind it is covered.
const EDGE = "clamp(1.25rem, 5vmin, 3.5rem)";
function SiriGlow({ p }: { p: number }) {
  const on = seg(p, 0, 0.15) * (1 - seg(p, 0.9, 1) * 0.5);
  const fade = (dir: string) => `linear-gradient(${dir}, #000, transparent ${EDGE}, transparent calc(100% - ${EDGE}), #000)`;
  const mask = `${fade("to right")}, ${fade("to bottom")}`;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
      style={{ opacity: on, maskImage: mask, WebkitMaskImage: mask, maskComposite: "add", WebkitMaskComposite: "source-over" }}>
      <div className="absolute -inset-1/4" style={{
        background: "conic-gradient(from 0deg, #c3ff00, #6dff3a, #00e5ff, #c3ff00, #fff200, #c3ff00, #6dff3a, #00e5ff, #c3ff00)",
        transform: `rotate(${p * 300}deg)`,
        filter: "blur(24px) saturate(1.2)",
      }} />
    </div>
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
    <Pinned span={1.6} label="Start free" status="Quiet">
      {(p, still) => <CloseStage art={art} p={still ? 1 : p} />}
    </Pinned>
  );
}

// The same kitchen through a whole day, one photograph per time: sunrise,
// midday, golden evening, night. The headline names the time of day, and
// ends on "day and night" once it's dark.
const TIMES = [
  { at: 0, word: "morning" },
  { at: 0.28, word: "afternoon" },
  { at: 0.52, word: "evening" },
  { at: 0.72, word: "night" },
];

function CloseStage({ art, p }: { art: Art; p: number }) {
  const day = seg(p, 0.16, 0.32), evening = seg(p, 0.42, 0.58), night = seg(p, 0.62, 0.78);
  const done = p >= 0.86;
  const word = [...TIMES].reverse().find((x) => p >= x.at)!.word;
  return (
    <div className="absolute inset-0 flex items-center">
      <Plate art={art} name="kitchen-morning" focus="70% 50%" />
      <div className="absolute inset-0" style={{ opacity: day }}>
        <Plate art={art} name="kitchen-day" focus="70% 50%" />
      </div>
      <div className="absolute inset-0" style={{ opacity: evening }}>
        <Plate art={art} name="kitchen" focus="70% 50%" />
      </div>
      <div className="absolute inset-0" style={{ opacity: night }}>
        <Plate art={art} name="kitchen-night" focus="70% 50%" />
      </div>
      <div className="absolute inset-0" style={{ opacity: 1 - night }}>
        <Plate art={art} name="phone" focus="70% 50%" />
      </div>
      <div className="absolute inset-0 ch-scrim-close" />
      <div className="relative mx-auto w-full max-w-6xl px-5 py-24 sm:px-6">
        <h2 className="ch-display max-w-2xl text-5xl ch-lh105 font-medium sm:text-7xl">
          {done ? (
            <>Let Ara take your next call, <span className="ch-fade-in">day and night.</span></>
          ) : (
            <>Let Ara take your next <span key={word} className="inline-block ch-fade-in">{word}</span> call.</>
          )}
        </h2>
        <Button size="lg" nativeButton={false} render={<Link href={START.href} />} className={cn("mt-8", startClass)}>{START.label}</Button>
        <p className="mt-4 text-sm ch-soft">Set up takes a few minutes, and you keep your number.</p>
        <p className="mt-6 flex gap-5 text-sm">
          <Link href="/pricing" className="underline underline-offset-4 hover:text-white">Pricing</Link>
          <Link href="/redial/business" className="underline underline-offset-4 hover:text-white">For business</Link>
          <Link href="/protect" className="underline underline-offset-4 hover:text-white">Scam protection</Link>
        </p>
      </div>
    </div>
  );
}
