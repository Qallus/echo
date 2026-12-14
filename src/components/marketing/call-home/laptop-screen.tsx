import { Bell, CircleCheck, Home, MessageSquareText, Phone, ShieldAlert, Sparkles, Workflow } from "lucide-react";
import { cn } from "@/lib/utils";
import { seg } from "./pinned";

// Ruth's Redial dashboard on her laptop (act 5), drawn at 640 x 400 and laid
// onto the photo's screen. It follows the real dashboard: the sidebar, the
// Dialpad page with its tabs, and a live call card with the transcript
// arriving line by line as you scroll. `t` runs the call (0 to 1); `ended`
// switches the card to the result.

export const LAPTOP = { w: 640, h: 400 };

const LINES = [
  { who: "Caller", text: "Grandma? It's me. I was in an accident and I need bail money." },
  { who: "Redial", text: "Before I pass this along, what's the family code word?" },
  { who: "Caller", text: "There's no time! Just buy gift cards and read me the numbers." },
  { who: "Redial", text: "Ruth will call you directly on the number she has. Goodbye." },
] as const;

const FLAGS = [
  { at: 0.4, text: "Code word: no match" },
  { at: 0.72, text: "Bail, gift cards, secrecy: likely scam" },
];

const NAV = [
  { icon: Home, label: "Home" },
  { icon: Sparkles, label: "Ask Echo" },
  { icon: Phone, label: "Dialpad", on: true },
  { icon: Workflow, label: "Call Tree" },
  { icon: MessageSquareText, label: "SMS" },
  { icon: Bell, label: "Notifications" },
];

function Logo() {
  return (
    <span className="flex items-center gap-1.5 text-[13px] font-semibold tracking-[0.28em] text-neutral-900">
      <span className="flex h-3.5 items-center gap-[2px]" aria-hidden>
        {[0.45, 0.8, 1, 0.65, 0.35].map((h, i) => <span key={i} className="w-[2px] rounded-full bg-neutral-900" style={{ height: `${h * 100}%` }} />)}
      </span>
      REDIAL
    </span>
  );
}

export function LaptopScreen({ t, ended }: { t: number; ended: boolean }) {
  const secs = Math.round(8 + t * 40);
  const shown = LINES.map((l, i) => {
    const a = i / LINES.length, b = (i + 0.8) / LINES.length;
    const k = ended ? 1 : seg(t, a, b);
    return { ...l, text: l.text.slice(0, Math.round(l.text.length * k)), on: k > 0 };
  }).filter((l) => l.on);
  return (
    <div className="flex h-full bg-white font-sans text-neutral-900" style={{ width: LAPTOP.w, height: LAPTOP.h }}>
      <aside className="flex w-[148px] shrink-0 flex-col gap-0.5 border-r border-neutral-200 bg-neutral-50 px-2.5 py-3 text-[11px]">
        <div className="px-1.5 pb-3"><Logo /></div>
        <div className="mb-2 flex items-center gap-2 px-1.5">
          <span className="flex size-6 items-center justify-center rounded-full bg-amber-200 text-[10px] font-semibold">R</span>
          <span className="leading-tight"><span className="block font-medium">Ruth</span><span className="block text-[9px] text-neutral-500">Personal</span></span>
        </div>
        {NAV.map(({ icon: Icon, label, on }) => (
          <span key={label} className={cn("flex items-center gap-2 rounded-md px-1.5 py-1.5", on && "bg-neutral-200/70 font-medium")}>
            <Icon className="size-3.5" /> {label}
          </span>
        ))}
      </aside>

      <main className="flex min-w-0 flex-1 flex-col px-4 pt-3">
        <p className="text-[17px] font-semibold">Dialpad</p>
        <div className="mt-1.5 flex gap-3 border-b border-neutral-200 text-[10.5px] text-neutral-500">
          {["Phone", "Callbacks", "Mirror", "Protection"].map((x, i) => (
            <span key={x} className={cn("pb-1.5", i === 0 && "border-b-2 border-neutral-900 font-medium text-neutral-900")}>{x}</span>
          ))}
        </div>

        <div className="mt-3 flex min-h-0 flex-1 flex-col rounded-xl border border-neutral-200 p-3 shadow-sm">
          <div className="flex items-center gap-2">
            {ended ? (
              <span className="flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-600"><ShieldAlert className="size-3" /> Scam blocked</span>
            ) : (
              <span className="flex items-center gap-1 rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-semibold text-white">
                <span className="size-1.5 animate-pulse rounded-full bg-white" /> Live
              </span>
            )}
            <span className="text-[12px] font-semibold">(213) 555-0186</span>
            <span className="text-[10.5px] text-neutral-500">Unknown · Los Angeles</span>
            <span className="ml-auto text-[10.5px] tabular-nums text-neutral-500">{ended ? "Ended 0:48" : `0:${String(secs).padStart(2, "0")}`}</span>
          </div>
          <p className="mt-0.5 text-[10px] text-neutral-500">{ended ? "Redial ended the call. Ruth's phone never rang." : "Redial is answering · Live transcript"}</p>

          <ol className="mt-2.5 flex min-h-0 flex-1 flex-col justify-end gap-1.5 overflow-hidden">
            {shown.map((l, i) => (
              <li key={i} className={cn("max-w-[82%] rounded-lg px-2.5 py-1.5 text-[11.5px] leading-snug",
                l.who === "Redial" ? "self-end bg-neutral-900 text-white" : "self-start bg-neutral-100")}>
                <span className={cn("mr-1 text-[9.5px] font-semibold", l.who === "Redial" ? "text-[#c3ff00]" : "text-neutral-500")}>{l.who}</span>
                {l.text}
              </li>
            ))}
          </ol>

          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {FLAGS.filter((f) => ended || t >= f.at).map((f) => (
              <span key={f.text} className="flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[9.5px] font-medium text-amber-800">
                <ShieldAlert className="size-3" /> {f.text}
              </span>
            ))}
            {ended && (
              <span className="flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[9.5px] font-medium text-emerald-800">
                <CircleCheck className="size-3" /> Katie notified · Number blocked
              </span>
            )}
          </div>
        </div>
        <div className="h-3" />
      </main>
    </div>
  );
}
