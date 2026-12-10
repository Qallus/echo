"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { AudioLines, CalendarCheck, PhoneIncoming, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// The layered scroll hero on /home-preview: a restaurant owner keeps working
// through the dinner rush while her phone takes a call. Scrolling moves the
// camera into the room (each plane at its own rate) and plays the call on
// the card: it comes in, the assistant screens it, a callback is booked.
// Built with the scroll-craft skill; brief in scrollcraft/builds/redial-dinner-rush.

type Stage = {
  from: number; to: number; icon: LucideIcon; title: string; tag: string; who: string; say: string;
  rows: [string, string][];
};

const STAGES: Stage[] = [
  {
    from: 0.06, to: 0.34, icon: PhoneIncoming, title: "Incoming call", tag: "Unknown caller", who: "(480) 555-0142",
    say: "Not in your contacts, so your assistant is answering for you.",
    rows: [["Screening", "On for unknown callers"], ["Your phone", "Stays quiet"]],
  },
  {
    from: 0.34, to: 0.6, icon: AudioLines, title: "Screening live", tag: "Live", who: "Maria Lopez, new caller",
    say: "Hi! Is Saturday the 14th open for a party of 40?",
    rows: [["Reason", "Event booking"], ["You can", "Listen in, guide or take over"]],
  },
  {
    from: 0.6, to: 0.9, icon: CalendarCheck, title: "Callback booked", tag: "Added to calendar", who: "Maria Lopez",
    say: "Friday at 10:00 AM, with the call summary and recording attached.",
    rows: [["Summary", "Party of 40, Sat the 14th"], ["Action items", "2"]],
  },
];

const SRC = "/marketing/dinner-rush";
const SIZES = "(min-width: 768px) max(100vw, 180vh), 110vh";
const clamp = (n: number) => Math.min(1, Math.max(0, n));

function stageAt(p: number) {
  if (p < STAGES[0].from) return -1;
  let i = 0;
  while (i + 1 < STAGES.length && p >= STAGES[i + 1].from) i++;
  return i;
}

// How much of a stage's line is typed at progress p (done by 70% of the stage).
function typedAt(p: number, i: number) {
  const s = STAGES[i];
  return Math.round(s.say.length * clamp((p - s.from) / ((s.to - s.from) * 0.7)));
}

export function ScrollHero() {
  const root = useRef<HTMLElement>(null);
  const room = useRef<HTMLDivElement>(null);
  const haze = useRef<HTMLDivElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  const group = useRef<HTMLDivElement>(null);
  const glass = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const [stage, setStage] = useState(-1);
  const [typed, setTyped] = useState(false);
  const [still, setStill] = useState(false);
  const lastP = useRef(0);

  // A new card mounts empty: fill its line from the last progress.
  useLayoutEffect(() => {
    if (stage >= 0 && line.current) line.current.textContent = STAGES[stage].say.slice(0, typedAt(lastP.current, stage));
  }, [stage]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const el = root.current;
    if (!el) return;
    let frame = 0;
    let visible = true;

    const paint = () => {
      frame = 0;
      const reduce = mq.matches;
      setStill(reduce);
      const rect = el.getBoundingClientRect();
      const travel = rect.height - window.innerHeight;
      const p = reduce ? 1 : clamp(travel > 0 ? -rect.top / travel : 0);
      lastP.current = p;

      if (!reduce) {
        set(room.current, `scale(${1.02 + 0.06 * p}) translate3d(0, ${-1.5 * p}%, 0)`);
        set(haze.current, `translate3d(${-3 * p}%, ${-4 * p}%, 0)`);
        set(copy.current, `translate3d(0, ${-5 * p}vh, 0) scale(${1 - 0.05 * p})`);
        set(group.current, `scale(${1 + 0.12 * p})`);
        set(glass.current, `translate3d(${4 * p}%, 0, 0) scale(${1 + 0.3 * p})`);
        if (copy.current) copy.current.style.opacity = String(1 - 0.45 * clamp((p - 0.2) / 0.5));
      } else {
        [room, haze, copy, group, glass].forEach((r) => r.current?.removeAttribute("style"));
      }

      const i = stageAt(p);
      setStage(i);
      if (i >= 0 && line.current) {
        const n = typedAt(p, i);
        line.current.textContent = STAGES[i].say.slice(0, n);
        setTyped(n >= STAGES[i].say.length);
      }
    };
    const schedule = () => { if (visible && !frame) frame = requestAnimationFrame(paint); };

    // Only track scroll while the hero is on screen.
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) schedule(); });
    io.observe(el);
    paint();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    mq.addEventListener("change", schedule);
    return () => {
      cancelAnimationFrame(frame);
      io.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      mq.removeEventListener("change", schedule);
    };
  }, []);

  const card = stage >= 0 ? STAGES[stage] : null;

  return (
    <section ref={root} className={cn("relative bg-[#0b0907] text-[#f5efe6]", still ? "h-[calc(100svh-3.5rem)]" : "h-[180svh] md:h-[220svh]")}>
      <div className="sticky top-14 h-[calc(100svh-3.5rem)] overflow-hidden">
        {/* The room and haze, behind the copy. */}
        <Frame className="z-0">
          <div ref={room} className="absolute inset-0 origin-[60%_100%] will-change-transform">
            <Image src={`${SRC}/room.webp`} alt="" fill priority sizes={SIZES} className="object-cover" />
          </div>
          <div ref={haze} className="absolute inset-0 opacity-70 will-change-transform">
            <Image src={`${SRC}/haze.webp`} alt="" fill sizes={SIZES} className="object-cover" />
          </div>
        </Frame>

        {/* A scrim only where the copy sits. */}
        <div className="pointer-events-none absolute inset-y-0 left-0 z-10 hidden w-[62%] bg-[linear-gradient(90deg,rgba(11,9,7,0.82)_0%,rgba(11,9,7,0.6)_45%,transparent_100%)] md:block" />

        <div className="relative z-10 mx-auto h-full w-full max-w-6xl px-4 sm:px-6">
          <div ref={copy} className="max-w-xl origin-top-left pt-8 will-change-transform md:flex md:h-[68%] md:flex-col md:justify-center md:pt-4">
            <p className="mb-3 hidden max-w-md text-xs font-medium tracking-[0.14em] text-[#f5efe6]/70 uppercase sm:block md:mb-4">
              AI communications for individuals, businesses and brands, on mobile and web
            </p>
            <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl">
              Answer, Transfer, Schedule, Transcribe &amp; More
            </h1>
            <p className="mt-3 max-w-lg text-[15px] text-balance text-[#f5efe6]/80 sm:text-lg md:mt-5">
              Your AI assistant answers every call, stops spam and scams, puts the important ones through and books the rest. Step in anytime from your phone or the web.
            </p>
            <div className="mt-5 flex flex-wrap gap-3 md:mt-8">
              <Button size="lg" nativeButton={false} render={<Link href="/signup" />} className="bg-[#f5efe6] text-[#15110f] hover:bg-white">
                Start free
              </Button>
              <Button size="lg" variant="outline" nativeButton={false} render={<Link href="/#redial" />}
                className="border-[#f5efe6]/30 bg-white/5 text-[#f5efe6] hover:bg-white/10 hover:text-white">
                See what Redial does
              </Button>
            </div>
          </div>
        </div>

        {/* The owner, her counter and phone, and the glass, in front of the copy: she passes in front of the headline. */}
        <Frame className="pointer-events-none z-20">
          <div ref={group} className="absolute inset-0 origin-[60%_100%] will-change-transform">
            <Image src={`${SRC}/counter-cut.webp`} alt="" fill priority sizes={SIZES} className="object-cover" />
            <Image src={`${SRC}/owner.webp`} alt="" fill priority sizes={SIZES} className="object-cover" />
            <div className="absolute top-[70.5%] left-[72%] w-[17%]">
              <span className={cn("absolute inset-[-12%] rounded-full bg-sky-100/25 blur-2xl", stage === 0 && !still && "animate-pulse")} />
              <Image src={`${SRC}/phone.webp`} alt="" width={1058} height={690} className="relative h-auto w-full" />
            </div>
          </div>
          <div ref={glass} className="absolute inset-0 origin-[100%_100%] will-change-transform">
            <Image src={`${SRC}/glass.webp`} alt="" fill sizes={SIZES} className="object-cover" />
          </div>
        </Frame>
        {/* Phones: blend the top of the photo into the copy above it. */}
        <div className="pointer-events-none absolute inset-x-0 top-[48%] z-20 h-[12%] bg-gradient-to-b from-[#0b0907] to-transparent md:hidden" />

        <p className="sr-only">
          Example call: an unknown caller is answered by the assistant, screened while the owner keeps working, and a callback is booked on her calendar.
        </p>
        {card && <CallCard key={stage} card={card} typed={typed} line={line} still={still} />}
      </div>
    </section>
  );
}

// One copy of the photo's frame. Each copy holds some of the planes, so the
// copy can sit between them. On phones the photo fills the lower 58%.
function Frame({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <div className={cn("absolute inset-x-0 bottom-0 h-[52%] overflow-hidden md:h-full", className)}>
      <div className="absolute top-0 left-1/2 aspect-video h-full min-w-full -translate-x-[60%] md:-translate-x-1/2">{children}</div>
    </div>
  );
}

function set(el: HTMLElement | null, transform: string) {
  if (el) el.style.transform = transform;
}

// The call, as the owner's phone would show it. Its line types with the scroll.
function CallCard({ card, typed, line, still }: { card: Stage; typed: boolean; line: React.RefObject<HTMLSpanElement | null>; still: boolean }) {
  const Icon = card.icon;
  return (
    <div aria-hidden
      className={cn("absolute bottom-4 left-1/2 z-40 w-[min(20rem,calc(100%-2rem))] -translate-x-1/2 rounded-2xl border border-black/5 bg-white/95 p-4 text-neutral-900 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.55)] backdrop-blur",
        "md:top-[18%] md:right-[5%] md:bottom-auto md:left-auto md:translate-x-0 xl:right-[9%]", !still && "hero-in")}>
      <div className="flex items-center gap-2">
        <span className="flex size-7 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-700"><Icon className="size-4" /></span>
        <span className="text-sm font-semibold">{card.title}</span>
        <span className="ml-auto text-[10px] font-medium tracking-wide text-neutral-500 uppercase">{card.tag}</span>
      </div>
      <p className="mt-1 text-xs text-neutral-500">{card.who}</p>
      <p className="mt-3 min-h-[3.75rem] rounded-xl border border-neutral-200 bg-neutral-50 p-3 text-sm leading-snug">
        <span ref={line}>{still ? card.say : ""}</span>
        {!typed && !still && <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-neutral-900" />}
      </p>
      <dl className={cn("mt-3 space-y-1 text-xs transition-opacity duration-500", typed || still ? "opacity-100" : "opacity-0")}>
        {card.rows.map(([k, v]) => (
          <div key={k} className="flex gap-2"><dt className="w-20 shrink-0 font-medium">{k}</dt><dd className="text-neutral-500">{v}</dd></div>
        ))}
      </dl>
    </div>
  );
}
