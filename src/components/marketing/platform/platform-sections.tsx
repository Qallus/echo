"use client";

import { useState } from "react";
import { AudioLines, Brain, CalendarCheck, Ear, PhoneIncoming, RefreshCcw, ShieldCheck, Sparkles, Zap, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { DeviceDemo, ECHO_SCENES } from "@/components/marketing/hero-demo/hero-demo";
import { REDIAL_SCENES } from "@/components/marketing/hero-demo/redial-scenes";
import { INDUSTRY_DEMOS } from "@/components/marketing/hero-demo/industry-scenes";
import { AUTO_DEMOS } from "@/components/marketing/hero-demo/auto-scenes";
import { between, useLoop } from "./use-loop";

// The /platform page's animated sections: what Redial does (four pillars),
// how it works (a loop), the same account on desktop and phone, and one
// story per industry.

// ── Pillars ─────────────────────────────────────────────────────────────
const PILLARS: { icon: LucideIcon; title: string; desc: string; Art: (p: { t: number }) => React.ReactNode }[] = [
  { icon: PhoneIncoming, title: "Answer", desc: "Every call picked up, day or night, in your words.", Art: AnswerArt },
  { icon: ShieldCheck, title: "Protect", desc: "Spam, robocalls and scams stopped before your phone rings.", Art: ProtectArt },
  { icon: CalendarCheck, title: "Book", desc: "Callbacks and appointments land on your calendar.", Art: BookArt },
  { icon: Brain, title: "Remember", desc: "Recording, transcript and summary for every call.", Art: RememberArt },
];

function AnswerArt({ t }: { t: number }) {
  const p = (t % 1500) / 1500;
  return (
    <div className="relative flex h-full items-center justify-center">
      {[0, 1].map((k) => {
        const q = (p + k / 2) % 1;
        return <span key={k} className="absolute size-10 rounded-full border-2 border-emerald-500" style={{ transform: `scale(${1 + q * 1.6})`, opacity: 1 - q }} />;
      })}
      <span className="relative flex size-10 items-center justify-center rounded-full bg-foreground text-background"><PhoneIncoming className="size-4" /></span>
    </div>
  );
}

function ProtectArt({ t }: { t: number }) {
  const k = between(t, 600, 1400);
  return (
    <div className="flex h-full items-center justify-center gap-3">
      <span className={cn("rounded-full border px-2 py-1 text-[11px] transition-opacity duration-500", k > 0.5 && "line-through decoration-rose-500 opacity-40")}>Gift card scam</span>
      <ShieldCheck className={cn("size-8 transition-colors duration-500", k > 0.5 ? "text-emerald-600" : "text-muted-foreground")} />
    </div>
  );
}

function BookArt({ t }: { t: number }) {
  const k = between(t, 500, 1300);
  return (
    <div className="flex h-full items-center justify-center">
      <div className="grid grid-cols-5 gap-1">
        {Array.from({ length: 10 }, (_, i) => (
          i === 7
            ? <span key={i} className="size-5 rounded bg-emerald-500" style={{ opacity: k, transform: `translateY(${(1 - k) * -14}px)` }} />
            : <span key={i} className="size-5 rounded bg-muted" />
        ))}
      </div>
    </div>
  );
}

function RememberArt({ t }: { t: number }) {
  const k = between(t, 0, 2400);
  return (
    <div className="flex h-full flex-col justify-center gap-1.5 px-6">
      {[1, 0.8, 0.9, 0.6].map((w, i) => (
        <span key={i} className="h-1.5 rounded-full bg-muted">
          <span className="block h-full rounded-full bg-foreground/70" style={{ width: `${Math.min(1, Math.max(0, k * 4 - i)) * w * 100}%` }} />
        </span>
      ))}
    </div>
  );
}

export function Pillars() {
  const { ref, t } = useLoop<HTMLDivElement>(3000);
  return (
    <div ref={ref} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {PILLARS.map(({ icon: Icon, title, desc, Art }) => (
        <div key={title} className="rounded-2xl border bg-background p-5">
          <div className="h-24 rounded-xl bg-muted/40"><Art t={t} /></div>
          <h3 className="mt-4 flex items-center gap-2 font-medium"><Icon className="size-4" />{title}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{desc}</p>
        </div>
      ))}
    </div>
  );
}

// ── How it works: a loop ────────────────────────────────────────────────
const STEPS: { icon: LucideIcon; title: string; desc: string }[] = [
  { icon: Ear, title: "Listen", desc: "Your assistant answers and hears the caller out." },
  { icon: Sparkles, title: "Understand", desc: "Who it is, what they need, how urgent it is." },
  { icon: Zap, title: "Act", desc: "Put it through, book it, text back or block it." },
  { icon: RefreshCcw, title: "Learn", desc: "Your rules, contacts and notes make the next call smarter." },
];
const STEP_MS = 2200;

export function LoopDiagram() {
  const { ref, t } = useLoop<HTMLDivElement>(STEP_MS * STEPS.length, 50);
  const active = Math.floor(t / STEP_MS);
  const sweep = t / (STEP_MS * STEPS.length);
  const R = 120, C = 2 * Math.PI * R;
  return (
    <div ref={ref} className="grid items-center gap-10 md:grid-cols-2">
      <div className="relative mx-auto aspect-square w-full max-w-[340px]">
        <svg viewBox="0 0 300 300" className="absolute inset-0 size-full -rotate-90" aria-hidden>
          <circle cx="150" cy="150" r={R} className="fill-none stroke-muted" strokeWidth="2" strokeDasharray="4 6" />
          <circle cx="150" cy="150" r={R} className="fill-none stroke-emerald-500" strokeWidth="3" strokeLinecap="round" strokeDasharray={`${C * sweep} ${C}`} />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <AudioLines className="size-6" />
          <p className="mt-1 text-sm font-semibold">Every call</p>
          <p className="text-xs text-muted-foreground">makes the next one better</p>
        </div>
        {STEPS.map(({ icon: Icon, title }, i) => {
          const a = (i / STEPS.length) * Math.PI * 2 - Math.PI / 2;
          const on = i === active;
          return (
            <span key={title} className={cn("absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium shadow-sm transition-colors duration-300",
              on ? "border-emerald-500 bg-emerald-500 text-white" : "bg-background")}
              style={{ left: `${50 + Math.cos(a) * 37}%`, top: `${50 + Math.sin(a) * 40}%` }}>
              <Icon className="size-3.5" />{title}
            </span>
          );
        })}
      </div>
      <ol className="space-y-3">
        {STEPS.map(({ title, desc }, i) => (
          <li key={title} className={cn("rounded-xl border p-4 transition-colors duration-300", i === active ? "border-foreground/30 bg-background shadow-sm" : "border-transparent")}>
            <p className="font-medium"><span className="mr-2 text-muted-foreground tabular-nums">{i + 1}</span>{title}</p>
            <p className="mt-1 text-sm text-muted-foreground">{desc}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

// ── Desktop and phone ──────────────────────────────────────────────────
export function Devices() {
  return (
    <div className="grid items-end gap-10 md:grid-cols-[minmax(0,1fr)_260px]">
      {/* Below md the desktop demo turns into a phone, so it gets a phone's width. */}
      <div className="mx-auto w-full max-w-[300px] min-w-0 md:max-w-none">
        <DeviceDemo scenes={ECHO_SCENES} title="Your dashboard" Logo={AudioLines} />
        <p className="mt-3 text-center text-sm text-muted-foreground">On your computer: calls, notes, calendar and contacts.</p>
      </div>
      <div className="mx-auto w-full max-w-[260px]">
        <DeviceDemo phone scenes={REDIAL_SCENES} title="Redial" Logo={AudioLines} />
        <p className="mt-3 text-center text-sm text-muted-foreground">On your phone: listen in, guide or take over.</p>
      </div>
    </div>
  );
}

// ── Industries ─────────────────────────────────────────────────────────
const INDUSTRIES = [
  { id: "home-services", label: "Home services", scenes: INDUSTRY_DEMOS["home-services"] },
  { id: "real-estate", label: "Real estate", scenes: INDUSTRY_DEMOS["real-estate"] },
  { id: "insurance", label: "Insurance", scenes: INDUSTRY_DEMOS.insurance },
  { id: "car-dealerships", label: "Car dealerships", scenes: AUTO_DEMOS["car-dealerships"] },
];

export function IndustryTabs() {
  const [id, setId] = useState(INDUSTRIES[0].id);
  const pick = INDUSTRIES.find((x) => x.id === id) ?? INDUSTRIES[0];
  return (
    <div>
      <div role="tablist" aria-label="Industries" className="flex flex-wrap justify-center gap-2">
        {INDUSTRIES.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={x.id === id} onClick={() => setId(x.id)}
            className={cn("rounded-full border px-4 py-1.5 text-sm transition-colors", x.id === id ? "border-foreground bg-foreground text-background" : "hover:bg-muted")}>
            {x.label}
          </button>
        ))}
      </div>
      <div className="mx-auto mt-8 w-full max-w-[300px]">
        <DeviceDemo key={pick.id} phone scenes={pick.scenes} title={pick.label} Logo={AudioLines} />
      </div>
    </div>
  );
}
