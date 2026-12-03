import {
  Ban, Bell, Bot, CalendarClock, CalendarDays, Check, Clock, FileText, GitBranch, Headphones, Hospital, KeyRound, Link2, MessageSquare, Mic, Moon, Phone, PhoneCall,
  PhoneForwarded, PhoneIncoming, Search, ShieldAlert, ShieldCheck, ShieldX, Sparkles, Star, Store, Sun, User, UsersRound, Volume2,
} from "lucide-react";
import { Named } from "@/components/marketing/agent-name";
import { cn } from "@/lib/utils";
import type { DemoScene } from "./hero-demo";
import { Chat, Checks, Choices, clickAt, DarkCall, DarkRow, Note, Opening, Panel, Player, Screen, Thread, Whisper, type SceneProps } from "./phone-kit";
import { AgentControls, Bubble, slowed } from "./redial-scenes";
import { Caret, In, Waveform, clock, typed } from "./scenes";

// The heroes of /features/*: one story per page (see landing-demo.tsx).

/* ------------------------------------------------------- AI receptionist */

function AfterHours({ t }: SceneProps) {
  return (
    <Opening t={t} tint="#4c1d95" kicker="Cedar Salon" title="Closed for the night" fix="{agent} is at the front desk" fixSub="Every call answered, day and night.">
      <DarkRow show={t > 300} icon={Moon} title="8:42 PM" sub="You open tomorrow at 9:00 AM" />
      <DarkCall show={t > 1300} icon={PhoneIncoming} color="bg-violet-600" over="New customer" title="(480) 555-0171" sub="Calling about an appointment" />
    </Opening>
  );
}
function InYourName({ t }: SceneProps) {
  return (
    <Screen title="Answers in your name" sub="With your hours, services and voice">
      <Chat t={t} lines={[
        { at: 300, who: "ai", text: "Thanks for calling Cedar Salon, this is {agent}. How can I help?" },
        { at: 1800, who: "caller", name: "Renee Walsh", text: "Do you do hair color on Saturdays?" },
        { at: 3900, who: "ai", text: "We do, from 9 to 4. Would you like a call back to set it up?" },
        { at: 5300, who: "caller", name: "Renee Walsh", text: "Yes please!" },
      ]} />
      <Panel show={t > 2800} icon={Store} title="Found in your business info" className="mt-auto">
        <p className="flex justify-between text-sm"><span className="text-muted-foreground">Hair color</span><span className="font-medium">Yes</span></p>
        <p className="mt-2 flex justify-between text-sm"><span className="text-muted-foreground">Saturday</span><span className="font-medium">9 AM to 4 PM</span></p>
      </Panel>
    </Screen>
  );
}
function RightCall({ t }: SceneProps) {
  const calls = [
    { icon: ShieldX, title: "Listing service", sub: "Sales pitch", to: "Screened out", at: 600, good: false },
    { icon: CalendarClock, title: "Renee Walsh", sub: "Color appointment", to: "Callback", at: 1400, good: true },
    { icon: Star, title: "Wedding party", sub: "Running late today", to: "Ring you", at: 2200, good: true },
  ];
  return (
    <Screen title="The right calls come through" sub="Everyone else is taken care of">
      {calls.map((c) => (
        <In key={c.title} show={t > c.at} className="flex items-center gap-3 rounded-xl border bg-background p-3">
          <span className="flex size-9 items-center justify-center rounded-lg bg-muted"><c.icon className="size-4" /></span>
          <span className="flex-1 leading-tight"><span className="block text-sm font-medium">{c.title}</span><span className="text-xs text-muted-foreground">{c.sub}</span></span>
          <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", c.good ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300" : "bg-red-500/10 text-red-700 dark:text-red-300")}>{c.to}</span>
        </In>
      ))}
      <div className="mt-auto" />
      <Whisper show={t > 3200} done={t > 5000} who="your cell" text="The wedding party. They're running 15 minutes late." />
    </Screen>
  );
}
function ReceptionRecap({ t }: SceneProps) {
  const rows = [["Renee Walsh", "Wants color Saturday. Call back at 9:15."], ["Wedding party", "15 minutes late. You took the call."], ["Dale Moore", "Asked for your address. Answered."]];
  return (
    <Screen title="Good morning" sub="Here's what happened while you were away">
      <div className="grid grid-cols-3 gap-2 text-center">
        {[["12", "answered"], ["4", "callbacks"], ["5", "spam stopped"]].map(([n, l], i) => <In key={l} show={t > 200 + i * 350} className="rounded-xl border bg-background py-3"><p className="text-2xl font-semibold tabular-nums">{n}</p><p className="text-[11px] text-muted-foreground">{l}</p></In>)}
      </div>
      {rows.map(([n, s], i) => <Panel key={n} show={t > 1500 + i * 800}><p className="text-sm font-semibold">{n}</p><p className="mt-0.5 text-[13px] text-muted-foreground">{s}</p></Panel>)}
      <Note show={t > 4200} icon={Bell} tone="dark" className="mt-auto">Reminder set: call Renee at 9:15 AM</Note>
    </Screen>
  );
}

/* --------------------------------------------------------- call screening */

function NeverStops({ t }: SceneProps) {
  const calls = [["(800) 555-0130", "Car warranty?"], ["(602) 555-0144", "The doctor?"], ["(480) 555-0199", "Wrong number?"], ["(623) 555-0162", "The school?"]];
  return (
    <Opening t={t} tint="#7f1d1d" kicker="Today" title="Who are all these people?" fix="{agent} will find out" fixSub="Unknown callers are asked first." fixAt={3400}>
      {calls.map(([n, q], i) => <DarkRow key={n} show={t > 300 + i * 600} icon={PhoneIncoming} title={n} sub={q} right="Missed" />)}
    </Opening>
  );
}
function AskedFirst({ t }: SceneProps) {
  return (
    <Screen title="Who's calling, and why?" sub="(602) 555-0144 · not in your contacts">
      <Chat t={t} lines={[
        { at: 300, who: "ai", text: "Hi, this is {agent}. May I ask who's calling, and why?" },
        { at: 2000, who: "caller", name: "Unknown caller", text: "It's Lakeside Clinic. Jordan's test results are ready." },
      ]} />
      <div className="flex w-40 self-center"><Waveform live bars={20} /></div>
      <Panel show={t > 3800} icon={Hospital} title="Lakeside Clinic" className="mt-auto">
        <p className="text-sm text-muted-foreground">Test results are ready</p>
        <div className="mt-4 grid grid-cols-2 gap-2 text-center text-sm font-medium">
          <span className="rounded-xl bg-muted py-3">Take a message</span>
          <span data-cursor="take" className={cn("rounded-xl py-3 transition-colors", t > 5300 ? "bg-emerald-700 text-white" : "bg-foreground text-background")}>{t > 5300 ? "Connected" : "Take the call"}</span>
        </div>
      </Panel>
    </Screen>
  );
}
function YourRules({ t }: SceneProps) {
  const lanes = [
    { icon: Star, who: "Mom", rule: "VIP", result: "Rings straight through", at: 400, c: "border-emerald-600", b: "bg-emerald-700" },
    { icon: Search, who: "New number", rule: "Unknown", result: "{agent} asks first", at: 1800, c: "border-sky-600", b: "bg-sky-700" },
    { icon: Ban, who: "Car warranty", rule: "Blocked", result: "Never rings", at: 3200, c: "border-red-600", b: "bg-red-600" },
  ];
  return (
    <Screen title="Your rules decide" sub="Set them once, change them any time">
      {lanes.map((l) => {
        const on = t > l.at + 600;
        return (
          <In key={l.who} show={t > l.at} className={cn("rounded-2xl border-2 bg-background p-4 transition-colors duration-500", on ? l.c : "border-border")}>
            <p className="flex items-center justify-between"><span className="text-lg font-semibold">{l.who}</span><span className="rounded-full bg-muted px-2.5 py-0.5 text-xs">{l.rule}</span></p>
            <p className={cn("mt-3 flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-white transition-all duration-500", l.b, on ? "translate-x-0 opacity-100" : "-translate-x-6 opacity-0")}><l.icon className="size-4" /><span><Named text={l.result} /></span></p>
          </In>
        );
      })}
      <Note show={t > 5000} tone="plain" icon={Clock} className="mt-auto">Pause screening whenever you want</Note>
    </Screen>
  );
}
function StepIn({ t }: SceneProps) {
  return (
    <Screen title="Step in any time" sub={`Live call · ${clock(22 + t / 1000)}`}>
      <Chat t={t} lines={[
        { at: 200, who: "caller", name: "Tom Ellis", text: "I have a question about the invoice." },
        { at: 1200, who: "ai", text: "Sure, which invoice is it?" },
      ]} />
      <In show={t > 2100} className="flex items-center gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-800 dark:text-sky-300"><Headphones className="size-4 shrink-0" /> You&apos;re listening. Your microphone is off.</In>
      <In show={t > 3400}><Bubble who="caller" name="Tom Ellis">Number 204. I can pay it today.</Bubble></In>
      <div className="mt-auto flex w-40 self-center"><Waveform live bars={20} /></div>
      <AgentControls active={t > 2000 ? "listen" : undefined} />
    </Screen>
  );
}
function NotVoicemail({ t }: SceneProps) {
  return (
    <Screen title="Messages, not voicemail" sub="Read it in five seconds">
      <Panel icon={MessageSquare} title="Message from Tom Ellis">
        <p className="min-h-16 text-[15px] leading-snug">{typed("Tom wants to pay invoice 204 today. Please send him the payment link.", t, 400, 34)}<Caret on={t < 2700} /></p>
      </Panel>
      <In show={t > 2900}><Player t={t} from={3300} /></In>
      <Panel show={t > 4000} title="Next step" icon={Check}><Checks t={t} at={4300} items={["Text Tom the payment link", "Mark invoice 204"]} /></Panel>
    </Screen>
  );
}

/* -------------------------------------------------------- scam protection */

function ScamCall({ t }: SceneProps) {
  return (
    <Opening t={t} tint="#78350f" kicker="Grandpa Lou's phone" title="A caller in a hurry" fix="Redial answered first" fixSub="Lou's phone never rang.">
      <DarkCall show={t > 400} icon={PhoneIncoming} color="bg-amber-600" over="Unknown caller" title="(305) 555-0128" sub="Says he's family" />
      <DarkRow show={t > 1300} icon={ShieldAlert} title="“It's Ben, your grandson!”" sub="The voice sounds real" />
      <DarkRow show={t > 2100} icon={ShieldAlert} title="“I need money right now.”" sub="Scams are built to rush you" />
    </Opening>
  );
}
function CodeWord({ t }: SceneProps) {
  const no = t > 3400;
  return (
    <Screen title="What's the family code word?" sub="Only your family knows it">
      <Chat t={t} lines={[
        { at: 300, who: "ai", text: "Happy to help, Ben. What's the family code word?" },
        { at: 1800, who: "caller", name: "“Ben”", text: "Uh, there's no time for that!" },
      ]} />
      <div className="mt-8 flex flex-col items-center">
        <span className={cn("flex size-24 items-center justify-center rounded-full transition-colors duration-500", no ? "bg-red-600 text-white" : "bg-muted")}><KeyRound className="size-10" /></span>
        <div className="mt-5 flex gap-2">{[0, 1, 2, 3, 4].map((i) => <span key={i} className={cn("flex size-11 items-center justify-center rounded-xl border-2 bg-background text-lg font-semibold", no && "border-red-600 text-red-600")}>{no ? "×" : ""}</span>)}</div>
      </div>
      <Note show={no} tone="bad" icon={ShieldX} className="mt-auto">No code word. Redial keeps checking.</Note>
    </Screen>
  );
}
function RealPerson({ t }: SceneProps) {
  return (
    <Screen title="Checking with the real Ben" sub="Redial calls his saved number">
      <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-center">
        <div className="rounded-2xl border-2 border-red-600 bg-background p-4"><User className="mx-auto size-8 text-red-600" /><p className="mt-2 text-sm font-semibold">Caller</p><p className="text-xs text-muted-foreground">On hold</p></div>
        <PhoneCall className={cn("size-6", t < 3000 && "animate-pulse")} />
        <div className={cn("rounded-2xl border-2 bg-background p-4 transition-colors", t > 2200 && "border-emerald-600")}><User className="mx-auto size-8 text-emerald-600" /><p className="mt-2 text-sm font-semibold">Real Ben</p><p className="text-xs text-muted-foreground">{t > 2200 ? "Answered" : "Ringing…"}</p></div>
      </div>
      <div className="mt-4"><Chat t={t} lines={[
        { at: 2500, who: "ai", text: "Ben, someone says they're you and needs money. Are you okay?" },
        { at: 4100, who: "caller", name: "Ben Harris", text: "That's not me. I'm at work, I'm fine." },
      ]} /></div>
      <Note show={t > 5400} icon={ShieldCheck} className="mt-auto">Ben is safe. The caller is not Ben.</Note>
    </Screen>
  );
}
function Stopped({ t }: SceneProps) {
  return (
    <Screen title="Scam stopped" sub="It knows the scripts scammers use">
      <div className="flex justify-center py-3"><span className={cn("flex size-28 items-center justify-center rounded-full transition-all duration-700", t > 3000 ? "scale-110 bg-red-600 text-white" : "bg-muted")}><ShieldX className="size-12" /></span></div>
      <Panel icon={ShieldAlert} title="Warning signs">
        <Checks t={t} at={400} step={600} warn icon={ShieldAlert} items={["Claimed to be family", "Wrong code word", "Asked for gift cards", "Said to keep it secret"]} />
      </Panel>
      <Note show={t > 3200} tone="bad" icon={Ban}>Call ended. Number blocked.</Note>
      <Note show={t > 4000} tone="plain" icon={Star} className="mt-auto">Real family still rings straight through</Note>
    </Screen>
  );
}
function FamilyTold({ t }: SceneProps) {
  return (
    <Screen title="Family knows right away" sub="Sent to the people you trust">
      <In show={t > 300} className="rounded-2xl bg-foreground p-4 text-background">
        <p className="text-xs opacity-70">Text to Dana, Lou&apos;s daughter</p>
        <p className="mt-1.5 text-[15px] leading-snug">Redial stopped a likely scam call to Lou. The caller pretended to be Ben. Lou&apos;s phone didn&apos;t ring.</p>
      </In>
      <Panel show={t > 2000} icon={FileText} title="Report">
        <dl className="space-y-2 text-sm">{[["Caller", "(305) 555-0128"], ["Claimed", "Grandson in trouble"], ["Asked for", "Gift cards"], ["Result", "Stopped"]].map(([a, b]) => <div key={a} className="flex justify-between"><dt className="text-muted-foreground">{a}</dt><dd className="font-medium">{b}</dd></div>)}</dl>
      </Panel>
      <In show={t > 3200}><Player t={t} from={3600} /></In>
      <Note show={t > 4600} tone="plain" icon={FileText} className="mt-auto">Ready to share with the bank or police</Note>
    </Screen>
  );
}

/* -------------------------------------------------------------- call tree */

function Node({ show, icon: Icon, title, on }: { show: boolean; icon: typeof Phone; title: string; on?: boolean }) {
  return <In show={show} className={cn("flex items-center justify-center gap-2 rounded-xl border-2 bg-background px-3 py-3 text-sm font-medium shadow-sm transition-colors duration-500", on && "border-emerald-600")}><Icon className="size-4 shrink-0" /><span><Named text={title} /></span></In>;
}
const Wire = ({ show }: { show: boolean }) => <In show={show} className="mx-auto h-5 w-px bg-muted-foreground/60">{null}</In>;

function BuildTree({ t }: SceneProps) {
  return (
    <Screen title="Build your phone menu" sub="Drag, drop, connect">
      <div className="mt-3">
        <Node show={t > 300} icon={PhoneIncoming} title="Call comes in" /><Wire show={t > 800} />
        <Node show={t > 1000} icon={Volume2} title="Greeting" /><Wire show={t > 1500} />
        <Node show={t > 1700} icon={Clock} title="Business hours" /><Wire show={t > 2200} />
        <Node show={t > 2400} icon={GitBranch} title="Menu" />
        <In show={t > 2900} className="mx-auto h-5 w-px bg-muted-foreground/60">{null}</In>
        <div className="grid grid-cols-2 gap-2">
          <Node show={t > 3200} icon={UsersRound} title="Sales" /><Node show={t > 3500} icon={Phone} title="Service" />
          <Node show={t > 3800} icon={Bot} title="{agent}" /><Node show={t > 4100} icon={Mic} title="Voicemail" />
        </div>
      </div>
      <Note show={t > 4700} icon={GitBranch} className="mt-auto">Your menu is ready to test</Note>
    </Screen>
  );
}
function PressKey({ t }: SceneProps) {
  const on = t > 2600;
  return (
    <Screen title="Callers find the right person" sub="“Press 1 for sales, 2 for service”">
      <div className="mx-auto mt-2 grid w-60 grid-cols-3 gap-3">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((k) => <span key={k} data-cursor={k === "2" ? "key2" : undefined} className={cn("flex aspect-square items-center justify-center rounded-full border text-2xl font-medium transition-colors", on && k === "2" ? "border-emerald-700 bg-emerald-700 text-white" : "bg-background")}>{k}</span>)}
      </div>
      <Panel show={t > 3200} icon={PhoneForwarded} title="Transferring to Service" className="mt-auto">
        <p className="rounded-lg bg-muted px-3 py-2 text-[13px]">Sam hears first: &ldquo;Paula, about a repair.&rdquo;</p>
      </Panel>
      <Note show={t > 4400}>Sam took the call</Note>
    </Screen>
  );
}
function Hours({ t }: SceneProps) {
  const night = t > 2600;
  const Icon = night ? Moon : Sun;
  return (
    <Screen title="It knows when you're open" sub="Days, nights and holidays">
      <div className={cn("flex flex-col items-center rounded-3xl py-9 text-white transition-colors duration-1000", night ? "bg-indigo-950" : "bg-sky-600")}>
        <Icon className="size-16" /><p className="mt-4 text-4xl font-semibold tabular-nums">{night ? "7:30 PM" : "10:15 AM"}</p><p className="mt-1 text-sm opacity-85">{night ? "Closed" : "Open"}</p>
      </div>
      <Choices picked={night ? "{agent} answers" : "Ring the team"} items={[
        { icon: UsersRound, title: "Ring the team", sub: "Monday to Friday, 8 to 5" }, { icon: Bot, title: "{agent} answers", sub: "Nights, weekends and holidays" },
      ]} />
      <Note show={t > 4200} tone="plain" icon={CalendarDays} className="mt-auto">Holiday hours change in seconds</Note>
    </Screen>
  );
}
function Greeting({ t }: SceneProps) {
  const made = t > 3600;
  return (
    <Screen title="Greeting Studio" sub="Record, upload or make one with AI">
      <Panel icon={FileText} title="What should it say?"><p className="min-h-16 text-[15px] leading-snug">{typed("Thanks for calling North Star Repair. Press 1 for sales, or 2 for service.", t, 300, 34)}<Caret on={t < 2600} /></p></Panel>
      <div className="grid grid-cols-4 gap-2 text-center text-xs font-medium">{["Ara", "Rex", "Eve", "Leo"].map((v) => <span key={v} className={cn("rounded-xl border bg-background py-3 transition-colors", t > 2700 && v === "Eve" && "border-foreground bg-foreground text-background")}><Mic className="mx-auto mb-1 size-4" />{v}</span>)}</div>
      <span data-cursor="make" className={cn("rounded-xl py-3 text-center text-sm font-medium transition-colors", made ? "bg-emerald-700 text-white" : "bg-foreground text-background")}>{made ? "Greeting ready" : "Make greeting"}</span>
      <In show={made}><Player t={t} from={3800} /></In>
    </Screen>
  );
}
function TreeLog({ t }: SceneProps) {
  return (
    <Screen title="Every call logged" sub="See the path each caller took">
      <Panel title="Paula Grant" icon={Phone}>
        <div className="mt-1 space-y-0">{["Greeting", "Pressed 2", "Service", "Sam answered"].map((s, i) => (
          <In key={s} show={t > 400 + i * 700} className="relative flex items-center gap-3 pb-4 last:pb-0"><span className="flex size-7 items-center justify-center rounded-full bg-emerald-700 text-white"><Check className="size-4" /></span><span className="text-sm font-medium">{s}</span></In>
        ))}</div>
      </Panel>
      <Panel show={t > 3400} icon={FileText} title="Summary"><p className="text-[13px] text-muted-foreground">Paula&apos;s dryer stopped heating. Sam is coming Tuesday morning.</p></Panel>
      <In show={t > 4200}><Player t={t} from={4500} /></In>
    </Screen>
  );
}

/* --------------------------------------------- recording and transcripts */

function RecordCall({ t }: SceneProps) {
  return (
    <Opening t={t} tint="#7f1d1d" kicker="Live call" title="You talk. Echo takes the notes." fix="Recording saved" fixSub="No typing while you listen." fixAt={3600}>
      <div className="flex flex-col items-center py-8">
        <span className="relative flex size-32 items-center justify-center rounded-full bg-red-600"><span className="absolute inset-0 animate-ping rounded-full bg-red-600/40" /><Mic className="relative size-14" /></span>
        <p className="mt-8 text-5xl font-light tabular-nums">{clock(t / 1000)}</p>
        <div className="mt-6 flex w-56"><Waveform live light bars={26} className="[&>span]:bg-white/60" /></div>
      </div>
      <DarkRow show={t > 900} icon={Volume2} title="Recording notice played" sub="When you choose to play it" />
    </Opening>
  );
}
function Transcript({ t }: SceneProps) {
  const L = [["Mia", "0:04", "Can we move the kitchen start to the 12th?"], ["You", "0:09", "Yes, the 12th works for us."], ["Mia", "0:14", "Great. I'll send the deposit on Friday."], ["You", "0:19", "Perfect. I'll order the cabinets then."]];
  return (
    <Screen title="Written down, word for word" sub="Who said what, and when">
      {L.map(([w, at, x], i) => (
        <In key={at} show={t > 300 + i * 1100} className={cn("rounded-2xl border-l-4 bg-background p-3.5 shadow-sm", w === "You" ? "border-emerald-600" : "border-sky-600")}>
          <p className="flex justify-between text-xs"><span className="font-semibold">{w}</span><span className="text-muted-foreground tabular-nums">{at}</span></p><p className="mt-1 text-sm">{x}</p>
        </In>
      ))}
      <div className="mt-auto"><Player t={t} /></div>
    </Screen>
  );
}
function SummaryCard({ t }: SceneProps) {
  return (
    <Screen title="The short version" sub="Ready as soon as it's transcribed">
      <Panel icon={Sparkles} title="Summary"><p className="min-h-20 text-[15px] leading-snug">{typed("The kitchen starts on the 12th. Mia sends the deposit Friday, and cabinets are ordered after that.", t, 300, 44)}<Caret on={t < 2700} /></p></Panel>
      <Panel show={t > 2800} icon={Check} title="Action items"><Checks t={t} at={3100} step={600} items={["Mia: send the deposit Friday", "You: order the cabinets", "You: update the schedule to the 12th"]} /></Panel>
      <Note show={t > 5000} icon={UsersRound} tone="dark" className="mt-auto">Shared with your team</Note>
    </Screen>
  );
}
function SearchAll({ t }: SceneProps) {
  const R = [["Mia Torres", "Tuesday", "send the", "Friday"], ["Cole Build", "Oct 3", "half the", "up front"], ["Team meeting", "Sep 28", "refund a", "in full"]];
  return (
    <Screen title="Search every call" sub="Find any word, jump to the moment">
      <p className="flex items-center gap-2 rounded-xl border bg-background px-3 py-3 text-sm"><Search className="size-4" />{typed("deposit", t, 500, 8)}<Caret on={t < 2000} /></p>
      {R.map(([w, d, a, b], i) => <Panel key={w} show={t > 1900 + i * 600}><p className="flex justify-between text-sm"><span className="font-semibold">{w}</span><span className="text-xs text-muted-foreground">{d}</span></p><p className="mt-1 text-[13px]">…{a} <mark className="rounded bg-amber-300/70 px-0.5 text-foreground dark:bg-amber-400/30">deposit</mark> {b}…</p></Panel>)}
    </Screen>
  );
}
function AskEcho({ t }: SceneProps) {
  return (
    <Screen title="Ask Echo" sub="About one call, or all of them">
      <In show={t > 300} className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-foreground px-4 py-3 text-sm text-background">What did Mia want changed?</In>
      <In show={t > 1500} className="max-w-[92%] rounded-2xl rounded-bl-sm border bg-background px-4 py-3 text-sm leading-relaxed shadow-sm"><Sparkles className="mb-2 size-4" />{typed("Two things: the start date moves to the 12th, and the island will be white oak.", t, 1700, 34)}<Caret on={t < 4100} /></In>
      <In show={t > 4300} className="flex gap-2 text-xs">{["Tuesday call, 0:04", "Oct 3 call, 2:10"].map((s) => <span key={s} className="rounded-full border bg-background px-3 py-1.5">{s}</span>)}</In>
      <Panel show={t > 5000} icon={FileText} title="Straight from your calls" className="mt-auto"><p className="text-[13px] text-muted-foreground">Tap a source to hear the moment.</p></Panel>
    </Screen>
  );
}

/* -------------------------------------------------------- business texting */

function TextInbox({ t }: SceneProps) {
  const M = [["Ivy Brooks", "Can I come in at 2 instead?"], ["Marcus Dean", "Got it, thank you!"], ["(602) 555-0177", "Do you have any openings?"], ["Priya Nair", "See you tomorrow"]];
  return (
    <Screen title="One inbox" sub="Your business line · (480) 555-0150">
      {M.map(([n, x], i) => (
        <In key={n} show={t > 300 + i * 600} className={cn("flex items-center gap-3 rounded-2xl border bg-background p-3.5", i === 0 && t > 3200 && "border-sky-600 shadow-md")}>
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-sky-700 text-white"><MessageSquare className="size-5" /></span>
          <span className="min-w-0 flex-1 leading-tight"><span className="block text-sm font-semibold">{n}</span><span className="block truncate text-[13px] text-muted-foreground">{x}</span></span>
          {i < 3 && i !== 1 && <span className="size-2.5 rounded-full bg-sky-600" />}
        </In>
      ))}
      <Note show={t > 3400} tone="dark" icon={Phone} className="mt-auto">Your personal cell stays private</Note>
    </Screen>
  );
}
function TextReply({ t }: SceneProps) {
  return <Thread t={t} name="Ivy Brooks" sub="From your business number" before={[{ text: "Can I come in at 2 instead?" }]} draft="Yes, 2:00 works. See you then!" sentAt={2400} after={[{ at: 3800, text: "You're the best!" }]} />;
}
function TextSchedule({ t }: SceneProps) {
  const on = t > 3600;
  return (
    <Screen title="Write now, send later" sub="Reminders that never get forgotten">
      <Panel icon={MessageSquare} title="Reminder"><p className="min-h-12 text-[15px]">{typed("Hi Ivy, a reminder about your visit tomorrow at 2:00.", t, 300, 34)}<Caret on={t < 2000} /></p></Panel>
      <Panel icon={CalendarClock} title="Send it">
        <div className="grid grid-cols-2 gap-2 text-center text-sm">{["Now", "In 1 hour", "Today 5 PM", "Tomorrow 9 AM"].map((s) => <span key={s} className={cn("rounded-xl border py-3 transition-colors", t > 2500 && s === "Today 5 PM" && "border-foreground bg-foreground text-background")}>{s}</span>)}</div>
        <span data-cursor="schedule" className={cn("mt-3 block rounded-xl py-3 text-center text-sm font-medium text-white transition-colors", on ? "bg-emerald-700" : "bg-sky-700")}>{on ? "Scheduled" : "Schedule text"}</span>
      </Panel>
      <Note show={t > 4200} tone="plain" icon={Clock} className="mt-auto">Goes out at 5:00 PM from your line</Note>
    </Screen>
  );
}
function TextStop({ t }: SceneProps) {
  return (
    <Screen title="STOP is handled for you" sub="No lists to keep by hand">
      <In show={t > 300} className="ml-auto max-w-[80%] rounded-2xl rounded-br-sm bg-sky-700 px-4 py-3 text-sm text-white">Our fall hours start Monday.</In>
      <In show={t > 1300} className="w-fit rounded-2xl rounded-bl-sm bg-muted px-4 py-3 text-lg font-semibold">STOP</In>
      <div className="flex flex-1 flex-col items-center justify-center"><span className={cn("flex size-28 items-center justify-center rounded-full transition-all duration-700", t > 2400 ? "scale-100 bg-foreground text-background" : "scale-75 bg-muted")}><Ban className="size-12" /></span><In show={t > 2600} className="mt-5 text-center text-lg font-semibold">No more texts to this number</In></div>
      <Note show={t > 3800} icon={ShieldCheck}>Done automatically</Note>
    </Screen>
  );
}
function TextTeam({ t }: SceneProps) {
  return (
    <Screen title="The whole team can help" sub="You choose who sees and replies">
      {[["Nora", "See and reply"], ["Eli", "See and reply"], ["Front desk", "See only"]].map(([n, p], i) => <In key={n} show={t > 300 + i * 600} className="flex items-center gap-3 rounded-2xl border bg-background p-3.5"><span className="flex size-10 items-center justify-center rounded-full bg-muted"><User className="size-5" /></span><span className="flex-1 text-sm font-semibold">{n}</span><span className="rounded-full bg-muted px-2.5 py-1 text-xs">{p}</span></In>)}
      <Panel show={t > 2500} icon={GitBranch} title="Texts from your phone menu" className="mt-auto"><p className="text-[13px] text-muted-foreground">A caller presses 3…</p><In show={t > 3500} className="mt-3 flex items-center gap-2 rounded-xl bg-sky-700 px-3 py-3 text-sm text-white"><Link2 className="size-4 shrink-0" /> Here&apos;s the map to our office</In></Panel>
    </Screen>
  );
}

const set = (s: DemoScene[]) => s.map(slowed);
export const FEATURE_DEMOS: Record<string, DemoScene[]> = {
  "ai-receptionist": set([
    { label: "After hours", ms: 5000, Scene: AfterHours, screen: "dark" }, { label: "Answers", ms: 7000, Scene: InYourName, screen: "light" },
    { label: "Right calls", ms: 6400, Scene: RightCall, screen: "light", cursor: clickAt("press1", 5000) }, { label: "Morning recap", ms: 6000, Scene: ReceptionRecap, screen: "light" },
  ]),
  "call-screening": set([
    { label: "Unknown calls", ms: 5200, Scene: NeverStops, screen: "dark" }, { label: "Ask first", ms: 6600, Scene: AskedFirst, screen: "light", cursor: clickAt("take", 5300) },
    { label: "Your rules", ms: 6400, Scene: YourRules, screen: "light" }, { label: "Step in", ms: 5600, Scene: StepIn, screen: "light", cursor: clickAt("listen", 2000) },
    { label: "Message", ms: 6200, Scene: NotVoicemail, screen: "light" },
  ]),
  "scam-protection": set([
    { label: "The call", ms: 5000, Scene: ScamCall, screen: "dark" }, { label: "Code word", ms: 5400, Scene: CodeWord, screen: "light" },
    { label: "Real person", ms: 7000, Scene: RealPerson, screen: "light" }, { label: "Stopped", ms: 5600, Scene: Stopped, screen: "light" },
    { label: "Family told", ms: 6200, Scene: FamilyTold, screen: "light" },
  ]),
  "call-tree": set([
    { label: "Build", ms: 6000, Scene: BuildTree, screen: "light" }, { label: "Menu", ms: 5800, Scene: PressKey, screen: "light", cursor: clickAt("key2", 2600) },
    { label: "Hours", ms: 5600, Scene: Hours, screen: "light" }, { label: "Greeting", ms: 6000, Scene: Greeting, screen: "light", cursor: clickAt("make", 3600) },
    { label: "Call log", ms: 6200, Scene: TreeLog, screen: "light" },
  ]),
  "call-recording": set([
    { label: "Record", ms: 5200, Scene: RecordCall, screen: "dark" }, { label: "Transcript", ms: 5800, Scene: Transcript, screen: "light" },
    { label: "Summary", ms: 6200, Scene: SummaryCard, screen: "light" }, { label: "Search", ms: 5000, Scene: SearchAll, screen: "light" },
    { label: "Ask Echo", ms: 6200, Scene: AskEcho, screen: "light" },
  ]),
  "business-texting": set([
    { label: "Inbox", ms: 5000, Scene: TextInbox, screen: "light" }, { label: "Reply", ms: 5400, Scene: TextReply, screen: "light", cursor: clickAt("send-text", 2400) },
    { label: "Schedule", ms: 5600, Scene: TextSchedule, screen: "light", cursor: clickAt("schedule", 3600) }, { label: "STOP", ms: 5200, Scene: TextStop, screen: "light" },
    { label: "Team", ms: 5400, Scene: TextTeam, screen: "light" },
  ]),
};
