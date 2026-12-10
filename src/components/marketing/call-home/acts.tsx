"use client";

import { useState } from "react";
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
const startClass = "bg-[#f4ece1] text-[#15110f] hover:bg-white";

// ---------------------------------------------------------------- 1 Ring --
// The kitchen and the phone on its counter share one 16:9 stage, so the phone
// stays on the counter as the camera eases in. The caller card floats above
// the phone (its flat screen is too foreshortened to read).
export function RingAct({ art }: { art: Art }) {
  return (
    <Pinned span={1.4} label="Your phone rings" status={(p) => (p < 0.6 ? "Incoming" : "Ara answering")}>
      {(p, still) => {
        const push = seg(p, 0.15, 0.6);
        const answered = still || p >= 0.6;
        const ringing = !still && !answered;
        return (
          <>
            {/* Back to front: room with its phone, dust, copy, caller card, near objects. */}
            <div className="absolute top-0 left-1/2 aspect-video h-full min-w-full -translate-x-[62%] md:-translate-x-1/2">
              <div className="absolute inset-0 origin-[65%_80%] will-change-transform" style={{ transform: `scale(${1.02 + 0.05 * push})` }}>
                <Plate art={art} name="kitchen" priority />
                <div className={cn("absolute inset-0", p < 0.15 && ringing && "ch-buzz")}>
                  <Plate art={art} name="phone" priority />
                </div>
                <span className={cn("absolute top-[79%] left-[65%] h-[6%] w-[9%] -translate-1/2 rounded-[50%] bg-sky-100/40 blur-xl", ringing ? "animate-pulse" : "opacity-40")} />
                <div className="absolute top-[73%] left-[57.5%] w-56 -translate-y-full">
                  <CallerCard answered={answered} />
                </div>
              </div>
              <div className="absolute inset-0 opacity-70 will-change-transform" style={{ transform: `translate3d(${-2 * p}%, ${-3 * p}%, 0)` }}>
                <Plate art={art} name="dust" />
              </div>
            </div>
            <div className="absolute inset-y-0 left-0 hidden w-[62%] bg-[linear-gradient(90deg,rgba(14,12,10,0.88),rgba(14,12,10,0.6)_50%,transparent)] md:block" />
            <div className="absolute inset-x-0 top-0 h-[58%] bg-gradient-to-b from-[#0e0c0a] from-50% to-transparent md:hidden" />

            <div className="relative z-10 mx-auto flex h-full max-w-6xl flex-col px-5 pt-16 sm:px-6 md:justify-center md:pt-0">
              <div className="max-w-xl">
                <h1 className="ch-display text-4xl leading-[1.05] font-medium text-balance sm:text-6xl">Your phone rings. Ara answers first.</h1>
                <p className="mt-4 max-w-md text-base text-[#f4ece1]/85 sm:mt-5 sm:text-lg">
                  Redial screens every call, stops likely scams, and puts through the people who matter.
                </p>
                <Button size="lg" nativeButton={false} render={<Link href={START.href} />} className={cn("mt-6 sm:mt-8", startClass)}>{START.label}</Button>
              </div>
            </div>

            <div className="pointer-events-none absolute inset-0 z-30 will-change-transform" style={{ transform: `translate3d(${-4 * push}%, ${12 * push}%, 0) scale(${1 + 0.1 * push})`, opacity: 1 - push }}>
              <Plate art={art} name="front" />
            </div>
          </>
        );
      }}
    </Pinned>
  );
}

// What the phone on the counter is showing, as real markup.
function CallerCard({ answered }: { answered: boolean }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-[#11131a]/90 p-3.5 text-white shadow-[0_18px_40px_-14px_rgba(0,0,0,0.8)] backdrop-blur">
      {answered ? (
        <>
          <p className="text-[11px] font-medium text-[#9db0ff]">Redial picked up</p>
          <p className="mt-1 text-base font-semibold">Ara is answering</p>
          <p className="text-xs text-white/60">Unknown · Phoenix, AZ</p>
          <Wave className="mt-3 h-6 w-full text-[#6f8cff]" />
          <p className="mt-2 text-[11px] text-white/50">Your phone stays quiet</p>
        </>
      ) : (
        <>
          <p className="flex items-center gap-1.5 text-[11px] font-medium text-white/60"><PhoneIncoming className="size-3.5" /> Incoming call</p>
          <p className="mt-1 text-base font-semibold">Unknown</p>
          <p className="text-xs text-white/60">(602) 555-0118 · Phoenix, AZ</p>
        </>
      )}
    </div>
  );
}

// A small live waveform, drawn with CSS so it costs nothing.
function Wave({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center justify-center gap-[3px]", className)} aria-hidden>
      {Array.from({ length: 18 }, (_, i) => (
        <span key={i} className="ch-wave w-[3px] rounded-full bg-current" style={{ height: `${30 + ((i * 37) % 60)}%`, animationDelay: `${(i % 6) * 90}ms` }} />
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
    <Pinned span={1} label="Every call rings the same" status="Incoming" className="bg-[#0e0c0a]">
      {(p) => {
        const reveal = seg(p, 0.78, 0.92);
        return (
          <div className="mx-auto grid h-full max-w-6xl items-center gap-8 px-5 sm:px-6 md:grid-cols-2">
            <div className="pt-14 md:pt-0">
              <h2 className="ch-display text-4xl leading-tight font-medium sm:text-5xl">Every call rings the same.</h2>
              <p className="mt-4 max-w-md text-lg text-[#a89a8a]">Spam? A new client? Your kid&apos;s school? You can&apos;t tell until you pick up.</p>
            </div>
            <ol className="relative mx-auto h-[19rem] w-full max-w-sm">
              {CALLERS.map((c, i) => {
                const t = seg(p, 0.05 + i * 0.13, 0.15 + i * 0.13);
                const depth = CALLERS.length - 1 - i;
                return (
                  <li key={c.number} className="absolute inset-x-0 top-0 rounded-2xl border border-white/10 bg-[#1a1612] p-4 shadow-[0_18px_40px_-18px_rgba(0,0,0,0.9)]"
                    style={{ opacity: t, transform: `translateY(${(1 - t) * -40 + i * 52}px) scale(${1 - depth * 0.015})`, zIndex: i }}>
                    <div className="flex items-center gap-3">
                      <span className="flex size-9 items-center justify-center rounded-full bg-white/5"><UserRound className="size-4 text-[#a89a8a]" /></span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">{c.name}</p>
                        <p className="text-xs text-[#a89a8a]">{c.number} · {c.place}</p>
                      </div>
                      <span className="ml-auto rounded-full bg-[#f4ece1] px-2 py-0.5 text-[11px] font-medium text-[#15110f]" style={{ opacity: reveal }}>{c.was}</span>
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
    <Pinned span={1.2} label="Ara answers first" status="Ara answering" className="bg-[#0e0c0a]">
      {(p) => (
        <div className="mx-auto grid h-full max-w-6xl content-center gap-8 px-5 sm:px-6 md:grid-cols-[1fr_1.1fr] md:items-center">
          <div className="pt-12 md:order-2 md:pt-0 md:pl-8">
            <h2 className="ch-display text-4xl leading-tight font-medium sm:text-5xl">Ara answers first.</h2>
            <p className="mt-4 max-w-md text-lg text-[#a89a8a]">
              She finds out who&apos;s calling and why, puts the important ones through and takes a message for the rest.
            </p>
          </div>
          <div className="rounded-3xl border border-white/10 bg-[#1a1612] p-5 md:order-1">
            <div className="mb-4 flex items-center gap-2 text-xs text-[#a89a8a]">
              <Wave className="h-4 w-14 text-[#6f8cff]" /> Live transcript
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
          <li key={i} className={cn("flex gap-3 text-sm leading-relaxed", l.who === "Ara" ? "text-[#f4ece1]" : "text-[#cfc4b6]")}>
            <span className={cn("w-14 shrink-0 text-xs leading-6 font-medium", l.who === "Ara" ? "text-[#8fa3ff]" : "text-[#a89a8a]")}>{l.who}</span>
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
    <Pinned span={0.8} label="Her phone never rang" status="Quiet" className="bg-[#0e0c0a]">
      {(p, still) => {
        const wipe = still ? 1 : seg(p, 0, 0.55);
        return (
          <>
            <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - wipe * 100}% 0 0)` }}>
              <Plate art={art} name="living-night" focus="35% 50%" />
              <div className="absolute inset-0 bg-[linear-gradient(0deg,rgba(14,12,10,0.7),transparent_60%)]" />
            </div>
            <div className="relative mx-auto flex h-full max-w-6xl items-end px-5 pb-[14vh] sm:px-6">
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
    <section aria-label="You're in control" data-call-status="Ara answering" className="bg-[#14110e] py-24 sm:py-32">
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 sm:px-6 md:grid-cols-2">
        <div>
          <h2 className="ch-display text-4xl leading-tight font-medium sm:text-5xl">Step in whenever you want.</h2>
          <p className="mt-4 max-w-md text-lg text-[#a89a8a]">Every call Ara takes is live on your phone and on the web. Try it.</p>
          <div className="mt-8 grid grid-cols-2 gap-2 sm:max-w-md" role="group" aria-label="Live call controls">
            {CONTROLS.map((x, i) => {
              const Icon = x.icon;
              return (
                <button key={x.key} type="button" aria-pressed={on === i} onClick={() => setOn(i)}
                  className={cn("flex min-h-12 items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm font-medium transition-colors",
                    on === i ? "border-[#2f5bff] bg-[#2f5bff] text-white" : "border-white/10 bg-white/[0.03] text-[#f4ece1] hover:bg-white/[0.07]")}>
                  <Icon className="size-4 shrink-0" /> {FEATURES[x.key].action}
                </button>
              );
            })}
          </div>
        </div>
        <div className="rounded-3xl border border-white/10 bg-[#1a1612] p-6" aria-live="polite">
          <div className="flex items-center gap-2 text-xs text-[#a89a8a]"><Wave className="h-4 w-14 text-[#6f8cff]" /> Ara is on a call · 1:42</div>
          <p className="mt-5 text-sm text-[#a89a8a]">{f.action}</p>
          <p className="mt-1 text-lg font-medium">{f.detail}</p>
          <div className="mt-5 rounded-xl border border-white/10 bg-black/20 p-4 text-sm">
            <p className="text-[#cfc4b6]">{c.line}</p>
            <p className="mt-2 text-xs text-[#a89a8a]">{c.say}</p>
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
    <Pinned span={0.9} label="Keep your number" status="Quiet" className="bg-[#0e0c0a]">
      {(p, still) => (
        <div className="flex h-full flex-col justify-center gap-10">
          <div className="mx-auto w-full max-w-6xl px-5 sm:px-6">
            <h2 className="ch-display text-4xl leading-tight font-medium sm:text-5xl">Keep your number.</h2>
            <p className="mt-4 max-w-lg text-lg text-[#a89a8a]">
              Redial works with the phone and carrier you already have. Calls forward to Ara when you don&apos;t pick up, or before your phone rings at all.
            </p>
            <Link href="/compatibility" className="mt-4 inline-block text-sm text-[#f4ece1] underline underline-offset-4 hover:text-white">Check your carrier</Link>
          </div>
          <div className={cn(still ? "flex flex-wrap gap-3 px-5" : "overflow-hidden")}>
            <ul className={cn("flex gap-3", still ? "flex-wrap" : "w-max pl-[max(1.25rem,calc((100vw-72rem)/2+1.5rem))] will-change-transform")}
              style={still ? undefined : { transform: `translateX(calc(${-p} * (100% - 100vw + 3rem)))` }}>
              {names.map((n) => (
                <li key={n} className="rounded-2xl border border-white/10 bg-[#1a1612] px-6 py-5 text-lg font-medium whitespace-nowrap">{n}</li>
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
    <Pinned span={1.2} label="Every call becomes notes" status="Quiet" className="bg-[#14110e]">
      {(p) => {
        const flat = seg(p, 0.1, 0.35);
        return (
          <div className="mx-auto grid h-full max-w-6xl content-center gap-8 px-5 sm:px-6 md:grid-cols-2 md:items-center">
            <div className="pt-12 md:pt-0">
              <h2 className="ch-display text-4xl leading-tight font-medium sm:text-5xl">Every call becomes notes.</h2>
              <p className="mt-4 max-w-md text-lg text-[#a89a8a]">
                Calls and meetings turn into transcripts, summaries and action items you can search and ask about.
              </p>
            </div>
            <div className="min-h-[22rem] rounded-3xl border border-white/10 bg-[#1a1612] p-6">
              <div className="flex h-14 items-center gap-[3px] text-[#6f8cff]" aria-hidden>
                {Array.from({ length: 40 }, (_, i) => (
                  <span key={i} className="w-[3px] rounded-full bg-current" style={{ height: `${(1 - flat) * (25 + ((i * 53) % 75)) + flat * 6}%`, opacity: 1 - flat * 0.6 }} />
                ))}
              </div>
              <div className="mt-4 space-y-1.5" style={{ opacity: seg(p, 0.3, 0.45) }}>
                <p className="text-xs text-[#a89a8a]">Transcript</p>
                {ANSWER.slice(0, 3).map((l, i) => (
                  <p key={i} className="truncate text-sm text-[#cfc4b6]"><span className="text-[#8fa3ff]">{l.who}:</span> {l.text}</p>
                ))}
              </div>
              <div className="mt-5" style={{ opacity: seg(p, 0.5, 0.65), transform: `translateY(${(1 - seg(p, 0.5, 0.65)) * 12}px)` }}>
                <p className="text-xs text-[#a89a8a]">Summary</p>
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
    <section aria-label="Start free" data-call-status="Quiet" className="relative flex min-h-[calc(100svh-3.5rem)] items-center overflow-hidden">
      <Plate art={art} name="kitchen-night" focus="70% 50%" />
      <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(14,12,10,0.85),rgba(14,12,10,0.35)_70%)]" />
      <div className="relative mx-auto w-full max-w-6xl px-5 py-24 sm:px-6">
        <h2 className="ch-display max-w-2xl text-5xl leading-[1.05] font-medium sm:text-7xl">Let Ara take the next call.</h2>
        <Button size="lg" nativeButton={false} render={<Link href={START.href} />} className={cn("mt-8", startClass)}>{START.label}</Button>
        <p className="mt-4 text-sm text-[#a89a8a]">Set up takes a few minutes, and you keep your number.</p>
        <p className="mt-6 flex gap-5 text-sm">
          <Link href="/pricing" className="underline underline-offset-4 hover:text-white">Pricing</Link>
          <Link href="/redial/business" className="underline underline-offset-4 hover:text-white">For business</Link>
          <Link href="/protect" className="underline underline-offset-4 hover:text-white">Scam protection</Link>
        </p>
      </div>
    </section>
  );
}
