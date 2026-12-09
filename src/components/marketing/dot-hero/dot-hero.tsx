"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { CalendarCheck, PhoneIncoming, ShieldCheck, AudioLines, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DotField } from "./dot-field";
import { SCENES } from "./scenes";

// The animated homepage hero (on /home-preview until it replaces the
// current one): a dot field that forms each moment of a call (it rings,
// the assistant screens it live, a callback is booked, a scam is stopped)
// with a card that types out what's happening.

type Card = { icon: LucideIcon; title: string; tag: string; who: string; say: string; rows: [string, string][] };

const CARDS: Record<(typeof SCENES)[number]["id"], Card> = {
  ring: {
    icon: PhoneIncoming, title: "Incoming call", tag: "Unknown caller", who: "(480) 555-0142",
    say: "Not in your contacts. Your assistant is answering for you…",
    rows: [["Screening", "On for unknown callers"], ["Your phone", "Stays quiet"]],
  },
  live: {
    icon: AudioLines, title: "Screening live", tag: "0:24", who: "Maria Lopez, new caller",
    say: "Hi! Is Saturday the 14th open for a party of 40?",
    rows: [["Reason", "Event booking"], ["Timing", "This week"], ["You can", "Listen in, guide or take over"]],
  },
  book: {
    icon: CalendarCheck, title: "Callback booked", tag: "Added to calendar", who: "Maria Lopez",
    say: "Friday at 10:00 AM, with the call summary and recording attached.",
    rows: [["Summary", "Party of 40, Sat the 14th"], ["Action items", "2"]],
  },
  protect: {
    icon: ShieldCheck, title: "Scam call stopped", tag: "Blocked", who: "(855) 555-0199",
    say: "Asked for a gift card payment. The call never reached you.",
    rows: [["Number", "Blocked for next time"], ["Family", "Alerted"]],
  },
};

const SCENE_MS = 6500;
const noop = () => () => {};
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function DotHero() {
  const [scene, setScene] = useState(0);
  const still = useSyncExternalStore(noop, reducedMotion, () => false);

  useEffect(() => {
    if (still) return;
    const t = setInterval(() => setScene((s) => (s + 1) % SCENES.length), SCENE_MS);
    return () => clearInterval(t);
  }, [still]);

  const id = SCENES[scene].id;
  return (
    <section className="relative isolate overflow-hidden border-b">
      <div className="mx-auto grid w-full max-w-6xl gap-6 px-4 pt-14 sm:px-6 md:min-h-[620px] md:grid-cols-2 md:items-center md:pt-0">
        <div className="relative z-10 max-w-xl md:py-20">
          <p className="mb-4 text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase">AI call screening with you in control</p>
          <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl">Every call answered. Only the right ones reach you.</h1>
          <p className="mt-5 max-w-lg text-lg text-balance text-muted-foreground">
            Your assistant picks up, finds out who&apos;s calling and why, books the callback and stops the scams. Listen in or take over anytime.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button size="lg" nativeButton={false} render={<Link href="/signup" />}>Start free</Button>
            <Button size="lg" variant="outline" nativeButton={false} render={<Link href="/#redial" />}>See how it works</Button>
          </div>
          <div className="mt-8 flex gap-1.5" role="tablist" aria-label="What Redial does">
            {SCENES.map((s, i) => (
              <button key={s.id} type="button" role="tab" aria-selected={i === scene} aria-label={CARDS[s.id].title} onClick={() => setScene(i)}
                className="group h-6 px-0.5">
                <span className={cn("block h-1 rounded-full transition-all", i === scene ? "w-8 bg-foreground" : "w-4 bg-foreground/20 group-hover:bg-foreground/40")} />
              </button>
            ))}
          </div>
        </div>

        {/* The field: behind everything on wide screens, its own block on phones. */}
        <div className="relative -mx-4 h-[440px] sm:-mx-6 md:static md:mx-0 md:h-auto">
          <DotField scene={scene} className="absolute inset-0 size-full text-foreground" />
          <CallCard key={id} card={CARDS[id]} still={still} />
        </div>
      </div>
    </section>
  );
}

// The card over the picture. Its quote types itself out.
function CallCard({ card, still }: { card: Card; still: boolean }) {
  const [n, setN] = useState(still ? card.say.length : 0);
  useEffect(() => {
    if (still) return;
    const t = setInterval(() => setN((x) => (x >= card.say.length ? x : x + 1)), 28);
    return () => clearInterval(t);
  }, [card.say, still]);
  const Icon = card.icon;
  const typing = n < card.say.length;

  return (
    <div className={cn("hero-in absolute bottom-6 left-1/2 z-10 w-[min(20rem,calc(100%-2rem))] -translate-x-1/2 rounded-2xl border bg-background/90 p-4 shadow-xl backdrop-blur",
      "md:right-[3%] md:bottom-[8%] md:left-auto md:translate-x-0 xl:right-[8%]")}>
      <div className="flex items-center gap-2">
        <span className="flex size-7 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"><Icon className="size-4" /></span>
        <span className="text-sm font-semibold">{card.title}</span>
        <span className="ml-auto text-[10px] font-medium tracking-wide text-muted-foreground uppercase">{card.tag}</span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{card.who}</p>
      <p className="mt-3 min-h-[3.75rem] rounded-xl border bg-muted/40 p-3 text-sm leading-snug">
        {card.say.slice(0, n)}
        {typing && <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-foreground" />}
      </p>
      <dl className={cn("mt-3 space-y-1 text-xs transition-opacity duration-500", typing ? "opacity-0" : "opacity-100")}>
        {card.rows.map(([k, v]) => (
          <div key={k} className="flex gap-2"><dt className="w-20 shrink-0 font-medium">{k}</dt><dd className="text-muted-foreground">{v}</dd></div>
        ))}
      </dl>
    </div>
  );
}
