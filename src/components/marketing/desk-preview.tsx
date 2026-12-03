"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Check, Clock, Headset, Mic, Package, PhoneForwarded, PhoneOff, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";

// A clickable sample of the Agent Desk (transfers and queues are still being built): the call steps, what to
// say at each one, and the business's people, queues and products. It plays
// by itself until someone clicks. All names and prices are made up.

type Step = { name: string; say: string; tip: string };
type Client = {
  name: string; kind: string; caller: string; reason: string; steps: Step[];
  people: { name: string; job: string; ext: string; status: "Free" | "On a call" | "Away" }[];
  queues: { name: string; waiting: number; time: string }[];
  products: { name: string; price: string; note: string }[];
};

const CLIENTS: Client[] = [
  {
    name: "Desert Air", kind: "Heating and cooling", caller: "Owen Reyes", reason: "AC is blowing warm air",
    steps: [
      { name: "Greet", say: "Thanks for calling Desert Air, this is Jamie. Is this Owen?", tip: "Smile. They've already told Redial why they called." },
      { name: "Find out", say: "I see your AC is blowing warm. When did that start?", tip: "Ask: Is anyone at home sensitive to heat? If yes, mark it urgent." },
      { name: "Offer", say: "We can send someone for an $89 visit. It comes off the price of the repair.", tip: "Don't promise a repair price. The tech does that." },
      { name: "Transfer", say: "I'll bring Priya on. She can pick a time with you.", tip: "Priya is free. Tell her the name and the problem first." },
      { name: "Wrap up", say: "You're all set, Owen. Is there anything else?", tip: "Save a short note for the team." },
    ],
    people: [{ name: "Priya", job: "Dispatch", ext: "102", status: "Free" }, { name: "Marcus", job: "Sales", ext: "104", status: "On a call" }, { name: "Dana", job: "Billing", ext: "106", status: "Away" }],
    queues: [{ name: "Service", waiting: 1, time: "0:40" }, { name: "Sales", waiting: 3, time: "2:15" }, { name: "Billing", waiting: 0, time: "0:00" }],
    products: [{ name: "Service visit", price: "$89", note: "Comes off the repair" }, { name: "Tune-up", price: "$129", note: "One system" }, { name: "Care plan", price: "$19/mo", note: "Two tune-ups a year" }],
  },
  {
    name: "Canyon Auto", kind: "Repair shop", caller: "Mia Fox", reason: "Needs new tires",
    steps: [
      { name: "Greet", say: "Canyon Auto, this is Jamie. Hi Mia!", tip: "Use the shop's name first." },
      { name: "Find out", say: "What are you driving, and do you know the tire size?", tip: "The size is printed on the side of the tire." },
      { name: "Offer", say: "Our all-season set is $540, put on and balanced.", tip: "Say the price is for most cars. The shop confirms." },
      { name: "Transfer", say: "I'll connect you to Luis at the tire desk.", tip: "Luis is free at extension 12." },
      { name: "Wrap up", say: "Thanks, Mia. Drive safe!", tip: "Save the car and tire size." },
    ],
    people: [{ name: "Luis", job: "Tires", ext: "12", status: "Free" }, { name: "Kelly", job: "Service", ext: "14", status: "Free" }, { name: "Ray", job: "Parts", ext: "16", status: "On a call" }],
    queues: [{ name: "Tires", waiting: 0, time: "0:00" }, { name: "Service", waiting: 2, time: "1:20" }, { name: "Parts", waiting: 1, time: "0:30" }],
    products: [{ name: "All-season set", price: "$540", note: "Put on and balanced" }, { name: "Oil change", price: "$59", note: "Up to 5 quarts" }, { name: "Alignment", price: "$110", note: "Most cars" }],
  },
];

const TABS = ["People", "Queues", "Products"] as const;
type Tab = (typeof TABS)[number];
const TAB_TITLE: Record<Tab, string> = { People: "Available people and extensions", Queues: "Transfer queues", Products: "Products and services" };
// The tab that helps most at each step.
const STEP_TAB: Tab[] = ["People", "Queues", "Products", "People", "Queues"];
const DOT = { Free: "bg-emerald-600", "On a call": "bg-amber-500", Away: "bg-zinc-400" };

// On computers the desk sits on a desktop monitor; on phones and tablets it's a plain card.
export function DeskMonitor({ start }: { start?: number }) {
  return (
    <div>
      <div className="lg:rounded-[1.75rem] lg:bg-neutral-900 lg:p-3.5 lg:pb-12 lg:shadow-2xl lg:ring-1 lg:ring-white/15"><DeskPreview start={start} /></div>
      <div aria-hidden className="hidden lg:block">
        <div className="mx-auto h-14 w-[14%] bg-gradient-to-b from-neutral-400 to-neutral-300 [clip-path:polygon(14%_0,86%_0,100%_100%,0_100%)]" />
        <div className="mx-auto h-3 w-[30%] rounded-t-sm rounded-b-xl bg-gradient-to-b from-neutral-300 to-neutral-400 shadow-md" />
      </div>
    </div>
  );
}

function DeskPreview({ start = 0 }: { start?: number }) {
  const [client, setClient] = useState(start);
  const [step, setStep] = useState(0);
  const [tab, setTab] = useState<Tab>("People");
  const [playing, setPlaying] = useState(true);
  const c = CLIENTS[client];
  const go = (i: number) => { setStep(i); setTab(STEP_TAB[i]); };

  useEffect(() => {
    if (!playing || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(() => {
      const next = (step + 1) % 5;
      if (next === 0) setClient((x) => (x + 1) % CLIENTS.length);
      setStep(next); setTab(STEP_TAB[next]);
    }, 4200);
    return () => clearTimeout(t);
  }, [playing, step]);

  return (
    <div className="overflow-hidden rounded-3xl border bg-background shadow-xl lg:rounded-xl">
      <div className="flex flex-wrap items-center gap-2 border-b bg-muted/40 px-4 py-3">
        <span className="flex items-center gap-2 text-sm font-semibold"><Headset className="size-4" /> Agent Desk</span>
        <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-medium">Sample</span>
        <div className="ml-auto flex items-center gap-1" role="group" aria-label="Choose a business">
          <span className="mr-1 hidden text-xs text-muted-foreground lg:inline">Your businesses</span>
          {CLIENTS.map((x, i) => (
            <button key={x.name} type="button" aria-pressed={i === client} onClick={() => { setPlaying(false); setClient(i); go(0); }}
              className={cn("rounded-lg px-3 py-1.5 text-xs font-medium", i === client ? "bg-foreground text-background" : "hover:bg-muted")}>{x.name}</button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:min-h-[32rem] lg:grid-cols-[13rem_minmax(0,1fr)_18rem]">
        <div className="min-w-0 border-b p-4 lg:border-r lg:border-b-0">
          <p className="text-xs font-medium text-muted-foreground">Call sequence</p>
          <ol className="mt-3 grid grid-cols-5 gap-0.5 lg:block lg:space-y-1">
            {c.steps.map((s, i) => (
              <li key={s.name}>
                <button type="button" aria-current={i === step ? "step" : undefined} onClick={() => { setPlaying(false); go(i); }}
                  className={cn("flex w-full flex-col items-center gap-1.5 rounded-xl px-0 py-2 text-[11px] lg:flex-row lg:gap-3 lg:px-3 lg:py-2.5 lg:text-left lg:text-sm", i === step ? "bg-foreground font-medium text-background" : "hover:bg-muted")}>
                  <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-xs", i < step ? "bg-emerald-700 text-white" : i === step ? "bg-background text-foreground" : "bg-muted text-foreground")}>{i < step ? <Check className="size-3.5" /> : i + 1}</span>
                  {s.name}
                </button>
              </li>
            ))}
          </ol>
        </div>

        <div className="flex flex-col gap-4 p-5">
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-muted/60 p-4">
            <span className="flex size-11 items-center justify-center rounded-full bg-foreground text-background"><UserRound className="size-5" /></span>
            <div className="min-w-0 flex-1"><p className="font-semibold">{c.caller}</p><p className="text-sm text-muted-foreground">{c.reason}</p></div>
            <span className="basis-full text-xs text-muted-foreground sm:basis-auto">{c.name} · {c.kind}</span>
          </div>
          <div key={`${client}-${step}`} className="flex min-h-56 flex-1 flex-col justify-center motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2">
            <p className="text-xs font-medium text-muted-foreground">Talk track · say this</p>
            <p className="mt-2 text-2xl leading-snug font-semibold text-balance">&ldquo;{c.steps[step].say}&rdquo;</p>
            <p className="mt-4 rounded-xl border border-dashed p-3 text-sm">{c.steps[step].tip}</p>
          </div>
          <div className="flex gap-2" aria-hidden>
            <span className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-muted py-2.5 text-sm"><Mic className="size-4" /> Mute</span>
            <span className={cn("flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-sm transition-colors", step === 3 ? "bg-emerald-700 text-white" : "bg-muted")}><PhoneForwarded className="size-4" /> Transfer</span>
            <span className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 py-2.5 text-sm text-white"><PhoneOff className="size-4" /> End</span>
          </div>
        </div>

        <div className="border-t p-4 lg:border-t-0 lg:border-l">
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1" role="group" aria-label="Business details">
            {TABS.map((x) => <button key={x} type="button" aria-pressed={tab === x} onClick={() => { setPlaying(false); setTab(x); }} className={cn("rounded-lg py-1.5 text-xs font-medium", tab === x && "bg-background shadow-sm")}>{x}</button>)}
          </div>
          <p className="mt-4 text-xs font-medium text-muted-foreground">{TAB_TITLE[tab]}</p>
          <ul className="mt-2 min-h-60 space-y-2">
            {tab === "People" && c.people.map((p) => (
              <li key={p.name} className={cn("flex items-center gap-3 rounded-xl border p-3", step === 3 && p.status === "Free" && p === c.people[0] && "border-emerald-700 ring-1 ring-emerald-700")}>
                <span className={cn("size-2.5 shrink-0 rounded-full", DOT[p.status])} />
                <div className="min-w-0 flex-1"><p className="text-sm font-medium">{p.name} · {p.job}</p><p className="text-xs text-muted-foreground">{p.status}</p></div>
                <span className="text-xs tabular-nums">Ext. {p.ext}</span>
              </li>
            ))}
            {tab === "Queues" && c.queues.map((q) => (
              <li key={q.name} className="rounded-xl border p-3">
                <p className="flex justify-between text-sm font-medium">{q.name}<span className="flex items-center gap-1 text-xs font-normal"><Clock className="size-3.5" />{q.time}</span></p>
                <div className="mt-2 flex gap-1.5">{[0, 1, 2, 3].map((i) => <span key={i} className={cn("h-2 flex-1 rounded-full", i < q.waiting ? "bg-amber-500" : "bg-muted")} />)}</div>
                <p className="mt-1.5 text-xs text-muted-foreground">{q.waiting ? `${q.waiting} waiting` : "No wait"}</p>
              </li>
            ))}
            {tab === "Products" && c.products.map((p) => (
              <li key={p.name} className="flex items-center gap-3 rounded-xl border p-3">
                <Package className="size-4 shrink-0" />
                <div className="min-w-0 flex-1"><p className="text-sm font-medium">{p.name}</p><p className="text-xs text-muted-foreground">{p.note}</p></div>
                <span className="text-sm font-semibold">{p.price}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground"><ArrowRight className="size-3.5" /> Click any step or tab to try it</p>
        </div>
      </div>
    </div>
  );
}
