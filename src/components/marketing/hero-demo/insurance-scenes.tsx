import {
  AudioLines, Bot, CalendarCheck, Car, Check, CircleCheck, FileText, Headset, House, Mic, PhoneForwarded, PhoneIncoming, Play, Send, ShieldCheck, ShieldX, UserPlus,
} from "lucide-react";
import { AgentName, Named } from "@/components/marketing/agent-name";
import { cn } from "@/lib/utils";
import type { DemoScene } from "./hero-demo";
import { Bubble, slowed } from "./redial-scenes";
import { Caret, In, Waveform, clock, typed } from "./scenes";

// The /for/insurance hero: a busy agency -> the assistant gathers a quote ->
// a claim goes to the claims desk -> a callback is booked -> a document
// reminder by text -> the call on the record. Same rules as scenes.tsx: drawn
// from `t`, and data-cursor marks what the cursor clicks.

type SceneProps = { t: number };
const CALLER = "Maria Chen";
const NUMBER = "(602) 555-0118";

function Screen({ title, sub, children }: { title: React.ReactNode; sub: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col bg-gradient-to-b from-muted/70 to-background px-5 pt-16 pb-12">
      <p className="text-xl font-semibold">{title}</p>
      <p className="text-[13px] text-muted-foreground">{sub}</p>
      <div className="mt-5 flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  );
}

// The problem: everyone is on the phone and a quote call comes in.
function BusyScene({ t }: SceneProps) {
  const picked = t > 3200;
  const team = [
    { name: "Nina", job: "Renewal call", at: 300, sec: 412 }, { name: "Omar", job: "Policy change", at: 700, sec: 265 }, { name: "Alex", job: "Claim follow-up", at: 1100, sec: 148 },
  ];
  return (
    <div className="relative h-full overflow-hidden bg-[radial-gradient(130%_75%_at_50%_0%,#1e3a5f_0%,#111827_55%,#09090b_100%)] px-6 pt-20 text-white">
      <p className="text-xs font-medium tracking-widest text-white/60 uppercase">Your agency</p>
      <p className="mt-1 text-[28px] leading-tight font-semibold">Everyone is on a call</p>
      <div className="mt-6 space-y-2.5">
        {team.map((p) => (
          <In key={p.name} show={t > p.at} className="flex items-center gap-3 rounded-2xl bg-white/10 p-3 ring-1 ring-white/10">
            <span className="flex size-10 items-center justify-center rounded-full bg-white/15"><Headset className="size-5" /></span>
            <span className="flex-1 leading-tight"><span className="block font-medium">{p.name}</span><span className="text-xs text-white/60">{p.job}</span></span>
            <span className="flex items-center gap-1.5 text-xs tabular-nums text-white/75"><span className="size-1.5 animate-pulse rounded-full bg-red-400" />{clock(p.sec + t / 1000)}</span>
          </In>
        ))}
      </div>
      <In show={t > 1800} className="mt-7 rounded-2xl bg-white p-4 text-neutral-900 shadow-2xl">
        <div className="flex items-center gap-3">
          <span className={cn("flex size-12 items-center justify-center rounded-full bg-sky-600 text-white", !picked && "animate-bounce")}><PhoneIncoming className="size-5" /></span>
          <span className="leading-tight"><span className="block text-xs text-neutral-500">New caller</span><span className="block text-lg font-semibold">{NUMBER}</span><span className="text-xs text-neutral-500">Shopping for a quote</span></span>
        </div>
      </In>
      <div className={cn(
        "absolute inset-x-0 bottom-0 rounded-t-[2rem] bg-background px-6 pt-6 pb-14 text-foreground transition-transform duration-700 ease-out",
        picked ? "translate-y-0" : "translate-y-full",
      )}>
        <div className="flex items-center gap-3">
          <span className="relative flex size-12 shrink-0 items-center justify-center rounded-full bg-foreground text-background"><span className="absolute inset-0 animate-ping rounded-full bg-foreground/30" /><AudioLines className="relative size-5" /></span>
          <div><p className="text-lg font-semibold"><AgentName /> picked up</p><p className="text-sm text-muted-foreground">The caller never hits voicemail.</p></div>
        </div>
      </div>
    </div>
  );
}

// The quote form fills itself in while the assistant talks.
function QuoteScene({ t }: SceneProps) {
  const fields = [
    { label: "Name", value: CALLER, at: 1900 }, { label: "Coverage", value: "Home and auto", at: 2500 }, { label: "Renews", value: "March 1", at: 5100 }, { label: "Best time", value: "After 3 PM", at: 5700 },
  ];
  return (
    <Screen title="New quote request" sub={<><AgentName /> is talking with {NUMBER} · {clock(8 + t / 1000)}</>}>
      <div className="space-y-2.5">
        <Bubble who="ai"><Named text="Happy to help. What's your name, and what would you like covered?" /></Bubble>
        <In show={t > 1200}><Bubble who="caller" name={CALLER}>Maria Chen. My house and two cars.</Bubble></In>
        <In show={t > 2900}><Bubble who="ai">Great. When does your policy renew, and when can we call?</Bubble></In>
        <In show={t > 4300}><Bubble who="caller" name={CALLER}>March 1st. After 3 is best.</Bubble></In>
      </div>
      <div className="mt-auto rounded-2xl border bg-background p-4 shadow-lg">
        <p className="flex items-center gap-2 text-sm font-semibold"><FileText className="size-4" /> Quote basics</p>
        <dl className="mt-3 space-y-2.5 text-sm">
          {fields.map((f) => (
            <div key={f.label} className="flex items-center justify-between border-b border-dashed pb-2 last:border-0 last:pb-0">
              <dt className="text-muted-foreground">{f.label}</dt>
              <dd className="flex min-h-5 items-center gap-1.5 font-medium">{typed(f.value, t, f.at, 30)}<Caret on={t > f.at && t < f.at + 500} />{t > f.at + 600 && <Check className="size-3.5 text-emerald-600" />}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Screen>
  );
}

// A claim call is sent to the claims desk, with a whisper before they answer.
function ClaimScene({ t }: SceneProps) {
  const chosen = t > 2300;
  const done = t > 5000;
  const desks = [{ name: "New business", icon: UserPlus }, { name: "Policy service", icon: House }, { name: "Claims", icon: Car }];
  return (
    <Screen title="A claim comes in" sub="Each caller goes to the right desk">
      <Bubble who="caller" name="James Park">Someone hit my car in a parking lot. I need to start a claim.</Bubble>
      <In show={t > 1100} className="mt-2.5"><Bubble who="ai">I&apos;m sorry to hear that. I&apos;ll get you to our claims desk.</Bubble></In>
      <div className="mt-6 flex flex-col items-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-foreground text-background shadow-lg"><Bot className="size-5" /></span>
        <span className="h-5 w-px bg-border" />
        <span className="h-px w-[68%] bg-border" />
        <div className="grid w-full grid-cols-3 gap-2">
          {desks.map(({ name, icon: Icon }) => {
            const on = chosen && name === "Claims";
            return (
              <div key={name} className="flex flex-col items-center">
                <span className={cn("h-5 w-px transition-colors", on ? "bg-emerald-600" : "bg-border")} />
                <span className={cn("flex w-full flex-col items-center gap-1.5 rounded-xl border bg-background py-3 text-[11px] font-medium transition-all duration-500", on ? "scale-105 border-emerald-600 shadow-lg" : chosen && "opacity-40")}>
                  <Icon className={cn("size-5", on && "text-emerald-600")} />{name}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <In show={t > 3000} className="mt-auto rounded-2xl border bg-background p-4 shadow-lg">
        <p className="flex items-center gap-2 text-sm font-semibold"><PhoneForwarded className="size-4" /> Calling Alex in claims</p>
        <p className="mt-2 rounded-lg bg-muted px-3 py-2 text-[13px]">&ldquo;James Park, new auto claim. Press 1 to take the call.&rdquo;</p>
        <p className="mt-2 text-[11px] text-muted-foreground">Only Alex hears this</p>
      </In>
      <In show={done} className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-600 px-3 py-2.5 text-sm font-medium text-white"><CircleCheck className="size-4" /> Connected. Alex took the call.</In>
    </Screen>
  );
}

// Everyone is busy, so the lead gets a callback time.
function CallbackScene({ t }: SceneProps) {
  const booked = t > 3000;
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri"];
  const slots = ["10:00 AM", "1:30 PM", "3:30 PM", "4:15 PM"];
  return (
    <Screen title="Callback booked" sub="The lead stays warm while you're busy">
      <Bubble who="ai">Nina can call you Thursday after 3. Does 3:30 work?</Bubble>
      <In show={t > 1300} className="mt-2.5"><Bubble who="caller" name={CALLER}>Yes, 3:30 is perfect.</Bubble></In>
      <div className="mt-6 rounded-2xl border bg-background p-4 shadow-lg">
        <div className="grid grid-cols-5 gap-1.5 text-center text-xs">
          {days.map((d, i) => <span key={d} className={cn("rounded-xl py-2", d === "Thu" ? "bg-foreground text-background" : "bg-muted/60")}>{d}<span className="block text-lg font-semibold tabular-nums">{12 + i}</span></span>)}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {slots.map((s) => {
            const on = booked && s === "3:30 PM";
            return <span key={s} className={cn("flex items-center justify-center gap-1.5 rounded-lg border py-2.5 text-sm transition-colors duration-500", on && "border-emerald-600 bg-emerald-600 font-medium text-white")}>{on && <Check className="size-4" />}{s}</span>;
          })}
        </div>
      </div>
      <In show={t > 3700} className="mt-4 rounded-2xl border bg-background p-4 shadow-sm">
        <p className="flex items-center gap-2 font-semibold"><CalendarCheck className="size-4 text-emerald-600" /> Call {CALLER}</p>
        <p className="mt-1 text-sm text-muted-foreground">Thursday, 3:30 PM · Nina</p>
        <p className="mt-2 text-[13px]">Home and auto quote. Renews March 1.</p>
      </In>
    </Screen>
  );
}

// A document reminder from the agency's own number.
function TextScene({ t }: SceneProps) {
  const sent = t > 3500;
  const draft = "Hi Maria, please send your current policy page before our call Thursday. Nina";
  return (
    <div className="flex h-full flex-col bg-gradient-to-b from-muted/70 to-background pt-14 pb-10">
      <div className="border-b pb-3 text-center">
        <span className="mx-auto flex size-11 items-center justify-center rounded-full bg-sky-500/15 text-sm font-semibold text-sky-800 dark:text-sky-300">MC</span>
        <p className="mt-1 text-sm font-semibold">{CALLER}</p>
        <p className="text-[11px] text-muted-foreground">From your agency&apos;s number</p>
      </div>
      <div className="flex flex-1 flex-col gap-3 px-4 pt-5 text-sm">
        <p className="text-center text-[11px] text-muted-foreground">Today 4:02 PM</p>
        <In show={sent} className="ml-auto max-w-[82%] rounded-2xl rounded-br-sm bg-sky-600 px-3.5 py-2.5 text-white">{draft}</In>
        <In show={t > 3900} className="-mt-1 text-right text-[11px] text-muted-foreground">Delivered</In>
        <In show={t > 4900} className="max-w-[82%] rounded-2xl rounded-bl-sm bg-muted px-3.5 py-2.5">Here it is. Talk Thursday!</In>
        <In show={t > 5300} className="flex w-56 items-center gap-3 rounded-2xl border p-3">
          <span className="flex size-10 items-center justify-center rounded-lg bg-red-500/10 text-red-600"><FileText className="size-5" /></span>
          <span className="leading-tight"><span className="block font-medium">Policy page</span><span className="text-xs text-muted-foreground">Photo</span></span>
        </In>
      </div>
      <div className="flex items-end gap-2 px-4">
        <p className="min-h-20 flex-1 rounded-2xl border px-3.5 py-2.5 text-sm">{sent ? <span className="text-muted-foreground">Text message</span> : <>{typed(draft, t, 300, 34)}<Caret on={t > 300} /></>}</p>
        <span data-cursor="send-text" className={cn("flex size-10 shrink-0 items-center justify-center rounded-full text-white transition-colors", sent ? "bg-emerald-600" : "bg-sky-600")}>{sent ? <Check className="size-5" /> : <Send className="size-5" />}</span>
      </div>
    </div>
  );
}

// "What did we tell them?" The recording, transcript and summary answer it.
function RecordScene({ t }: SceneProps) {
  const playing = t > 1200;
  const lines = [{ at: 1500, who: "Nina", text: "Your quote covers the house and both cars." }, { at: 2700, who: "Maria", text: "And the deductible is $1,000?" }, { at: 3800, who: "Nina", text: "Yes, $1,000 on each." }];
  return (
    <Screen title="Every call on the record" sub={<>{CALLER} · Thursday, 3:30 PM</>}>
      <p className="flex items-center gap-2 rounded-xl border bg-background px-3 py-2 text-xs"><Mic className="size-4" /> Recording notice played</p>
      <div className="mt-3 flex items-center gap-3 rounded-2xl bg-foreground p-4 text-background">
        <span data-cursor="play-call" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-background text-foreground"><Play className="size-5 fill-current" /></span>
        <Waveform bars={26} live={playing} className={playing ? "[&>span]:bg-background/70" : "[&>span]:bg-background/40"} />
        <span className="text-xs tabular-nums">{clock(playing ? (t - 1200) / 1000 + 94 : 94)}</span>
      </div>
      <div className="mt-3 space-y-2.5 rounded-2xl border bg-background p-4 text-[13px]">
        {lines.map((l) => <In key={l.at} show={t > l.at}><p><span className="font-semibold">{l.who}</span> {l.text.includes("$1,000") ? <mark className="rounded bg-amber-300/60 px-0.5 text-foreground dark:bg-amber-400/30">{l.text}</mark> : l.text}</p></In>)}
      </div>
      <In show={t > 4800} className="mt-3 rounded-2xl border bg-background p-4 text-[13px] shadow-sm">
        <p className="flex items-center gap-2 font-semibold"><FileText className="size-4" /> Summary</p>
        <p className="mt-1 text-muted-foreground">Home and auto quote reviewed. $1,000 deductible confirmed. Nina sends the paperwork Friday.</p>
      </In>
      <In show={t > 5700} className="mt-auto grid grid-cols-2 gap-2 text-xs font-medium">
        <span className="flex items-center gap-2 rounded-xl border bg-background p-3"><ShieldCheck className="size-4 text-emerald-600" /> Saved to Echo</span>
        <span className="flex items-center gap-2 rounded-xl border bg-background p-3"><ShieldX className="size-4 text-red-600" /> Spam screened</span>
      </In>
    </Screen>
  );
}

export const INSURANCE_SCENES: DemoScene[] = ([
  { label: "Busy office", ms: 5000, Scene: BusyScene, screen: "dark" },
  { label: "Quote basics", ms: 7400, Scene: QuoteScene, screen: "light" },
  { label: "Claim routed", ms: 6400, Scene: ClaimScene, screen: "light" },
  { label: "Callback", ms: 5400, Scene: CallbackScene, screen: "light" },
  { label: "Text", ms: 6600, Scene: TextScene, screen: "light", cursor: [{ at: 2700, target: "send-text" }, { at: 3300, target: "send-text", click: true }] },
  { label: "On the record", ms: 7000, Scene: RecordScene, screen: "light", cursor: [{ at: 300, target: "play-call" }, { at: 1000, target: "play-call", click: true }] },
] satisfies DemoScene[]).map(slowed);
