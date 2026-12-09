"use client";

import { AudioLines, BarChart3, CalendarDays, Check, FileText, PhoneIncoming, ShieldCheck, UsersRound, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { between, useLoop } from "./use-loop";

// The platform page's sliding row of small Redial screens. Each one plays
// a few seconds of the real thing (calls coming in, a transcript typing, a
// booking landing on the calendar) with made-up data. The row drifts
// sideways on its own and stops while you hover.

const LOOP = 9000;
type P = { t: number };

function Window({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: React.ReactNode }) {
  return (
    <div className="w-[19rem] shrink-0 overflow-hidden rounded-2xl border bg-background shadow-sm">
      <div className="flex items-center gap-2 border-b bg-muted/40 px-3 py-2">
        <span className="flex gap-1">{[0, 1, 2].map((i) => <span key={i} className="size-2 rounded-full bg-foreground/15" />)}</span>
        <Icon className="ml-1 size-3.5 text-muted-foreground" />
        <span className="text-xs font-medium">{title}</span>
      </div>
      <div className="h-52 p-3 text-xs">{children}</div>
    </div>
  );
}

const count = (t: number, a: number, b: number, to: number) => Math.round(to * between(t, a, b));

function CallsToday({ t }: P) {
  const k = between(t, 300, 2600), r = 34, c = 2 * Math.PI * r;
  const parts = [{ n: 31, color: "stroke-emerald-500", label: "Screened" }, { n: 12, color: "stroke-sky-500", label: "Put through" }, { n: 5, color: "stroke-rose-500", label: "Blocked" }];
  let off = 0;
  return (
    <div className="flex h-full items-center gap-4">
      <svg viewBox="0 0 90 90" className="size-28 -rotate-90">
        <circle cx="45" cy="45" r={r} className="fill-none stroke-muted" strokeWidth="10" />
        {parts.map((p) => {
          const len = (p.n / 48) * c * k;
          const el = <circle key={p.label} cx="45" cy="45" r={r} className={cn("fill-none", p.color)} strokeWidth="10" strokeDasharray={`${len} ${c}`} strokeDashoffset={-off} />;
          off += len;
          return el;
        })}
      </svg>
      <div className="space-y-2">
        <p><span className="text-2xl font-semibold tabular-nums">{count(t, 300, 2600, 48)}</span> <span className="text-muted-foreground">calls today</span></p>
        {parts.map((p) => <p key={p.label} className="flex items-center gap-1.5"><span className={cn("size-2 rounded-full", p.color.replace("stroke", "bg"))} />{p.label} <span className="ml-auto pl-3 tabular-nums">{count(t, 300, 2600, p.n)}</span></p>)}
      </div>
    </div>
  );
}

const LINES = [
  { at: 400, who: "Assistant", text: "Thanks for calling Saguaro Hall. Who's calling, and what's it about?" },
  { at: 2600, who: "Caller", text: "Hi, it's Maria. Is Saturday the 14th open for 40 people?" },
  { at: 5000, who: "Assistant", text: "Let me check with the team. Can I get a callback number?" },
];
function LiveCall({ t }: P) {
  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex items-center gap-2 rounded-lg bg-emerald-500/10 px-2 py-1.5 text-emerald-800 dark:text-emerald-300">
        <span className="flex h-3 items-end gap-[2px]">{[0, 1, 2, 3].map((i) => <span key={i} className="hero-bar w-[3px] rounded-full bg-current" style={{ height: "100%", animationDelay: `${i * 0.15}s` }} />)}</span>
        Live · Maria Lopez <span className="ml-auto tabular-nums">0:{String(Math.min(59, Math.floor(t / 1000) + 12)).padStart(2, "0")}</span>
      </div>
      {LINES.filter((l) => t >= l.at).map((l) => {
        const n = Math.floor((t - l.at) / 25);
        return (
          <p key={l.at} className={cn("rounded-lg px-2 py-1.5", l.who === "Caller" ? "ml-6 bg-muted" : "mr-6 border")}>
            <span className="block text-[10px] font-medium text-muted-foreground">{l.who}</span>{l.text.slice(0, n)}
          </p>
        );
      })}
    </div>
  );
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];
const EVENTS = [{ d: 0, y: 8, h: 18, at: 300 }, { d: 1, y: 40, h: 22, at: 700 }, { d: 2, y: 14, h: 16, at: 1100 }, { d: 3, y: 52, h: 18, at: 1500 }];
function Calendar({ t }: P) {
  const k = between(t, 3000, 3700);
  return (
    <div className="grid h-full grid-cols-5 gap-1">
      {DAYS.map((d, i) => (
        <div key={d} className="relative rounded-md bg-muted/40">
          <p className="py-1 text-center text-[10px] text-muted-foreground">{d}</p>
          {EVENTS.filter((e) => e.d === i && t >= e.at).map((e) => (
            <span key={e.y} className="hero-in absolute inset-x-1 rounded bg-sky-500/20" style={{ top: `${e.y + 18}%`, height: `${e.h}%` }} />
          ))}
          {i === 4 && k > 0 && (
            <span className="absolute inset-x-1 rounded bg-emerald-500 px-1 py-0.5 text-[9px] leading-tight font-medium text-white shadow"
              style={{ top: `${26 + (1 - k) * -20}%`, height: "30%", opacity: k }}>Callback · Maria 10:00</span>
          )}
        </div>
      ))}
    </div>
  );
}

const PEOPLE = [["Maria Lopez", "Event booking", true], ["Dev Patel", "Client"], ["Ana Ruiz", "Vendor"], ["Chris Moore", "Client"], ["Lee Park", "Prospect"]] as const;
function Contacts({ t }: P) {
  return (
    <ul className="space-y-1.5">
      {PEOPLE.map(([name, kind, fresh], i) => t >= 300 + i * 400 && (
        <li key={name} className="hero-in flex items-center gap-2 rounded-lg border px-2 py-1.5">
          <span className="flex size-6 items-center justify-center rounded-full bg-muted text-[10px] font-medium">{name.split(" ").map((x) => x[0]).join("")}</span>
          <span className="font-medium">{name}</span>
          <span className={cn("ml-auto rounded-full px-1.5 py-0.5 text-[10px]", fresh ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "text-muted-foreground")}>{fresh ? "New lead" : kind}</span>
        </li>
      ))}
    </ul>
  );
}

const SUMMARY = ["Party of 40 on Saturday the 14th", "Needs a quote by Wednesday", "Prefers the garden room"];
function Recording({ t }: P) {
  return (
    <div className="space-y-2">
      <p className="font-medium">Call with Maria Lopez <span className="font-normal text-muted-foreground">· 2:41</span></p>
      <div className="flex h-6 items-center gap-[2px]">
        {Array.from({ length: 48 }, (_, i) => (
          <span key={i} className={cn("w-[3px] rounded-full", i / 48 < between(t, 0, 3000) ? "bg-foreground" : "bg-foreground/20")} style={{ height: `${Math.round(25 + Math.abs(Math.sin(i * 1.7)) * 75)}%` }} />
        ))}
      </div>
      <p className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">Summary</p>
      {SUMMARY.map((s, i) => t >= 3200 + i * 700 && <p key={s} className="hero-in flex gap-1.5"><Check className="mt-px size-3 shrink-0 text-emerald-600" />{s}</p>)}
    </div>
  );
}

const BARS = [42, 58, 51, 66, 72, 61, 80];
function Analytics({ t }: P) {
  const k = between(t, 300, 2200);
  return (
    <div className="flex h-full flex-col">
      <p><span className="text-2xl font-semibold tabular-nums">{count(t, 300, 2200, 98)}%</span> <span className="text-muted-foreground">answered this week</span></p>
      <div className="mt-auto flex h-28 items-end gap-2">
        {BARS.map((b, i) => <span key={i} className="flex-1 rounded-t bg-foreground/80 transition-[height] duration-300" style={{ height: `${b * k}%` }} />)}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">{["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i}>{d}</span>)}</div>
    </div>
  );
}

const BLOCKED = ["(855) 555-0199 · Gift card scam", "(202) 555-0147 · Robocall", "(888) 555-0110 · Car warranty"];
function Shield({ t }: P) {
  return (
    <div className="space-y-2">
      <p className="flex items-center gap-2"><ShieldCheck className="size-5 text-emerald-600" /><span className="text-2xl font-semibold tabular-nums">{count(t, 200, 2400, 27)}</span> <span className="text-muted-foreground">spam and scam calls stopped</span></p>
      {BLOCKED.map((b, i) => t >= 2600 + i * 600 && <p key={b} className="hero-in rounded-lg border px-2 py-1.5 text-muted-foreground line-through decoration-rose-500/60">{b}</p>)}
    </div>
  );
}

const SCREENS: { icon: LucideIcon; title: string; Body: (p: P) => React.ReactNode }[] = [
  { icon: PhoneIncoming, title: "Calls", Body: CallsToday },
  { icon: AudioLines, title: "Live call", Body: LiveCall },
  { icon: CalendarDays, title: "Calendar", Body: Calendar },
  { icon: UsersRound, title: "Contacts", Body: Contacts },
  { icon: FileText, title: "Recordings", Body: Recording },
  { icon: BarChart3, title: "Analytics", Body: Analytics },
  { icon: ShieldCheck, title: "Protection", Body: Shield },
];

export function MiniDashboards() {
  const { ref, t } = useLoop<HTMLDivElement>(LOOP);
  const row = (copy: number) => SCREENS.map(({ icon, title, Body }) => (
    <Window key={`${copy}-${title}`} icon={icon} title={title}><Body t={t} /></Window>
  ));
  return (
    <div ref={ref} className="group relative overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_6%,#000_94%,transparent)]">
      {/* Two copies, so the drift loops without a jump. */}
      <div className="marquee flex w-max gap-4 py-2 group-hover:[animation-play-state:paused]">
        {row(0)}
        <div aria-hidden className="flex gap-4">{row(1)}</div>
      </div>
    </div>
  );
}
