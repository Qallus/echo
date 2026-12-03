import {
  ArrowDown, Bot, Check, Clock, FileText, GitBranch, Headphones, Headset, Hash, MessageSquareLock, Phone, PhoneForwarded, PhoneIncoming, PhoneMissed, Send, ShieldCheck, ShieldX, Star,
  User, UsersRound, Voicemail,
} from "lucide-react";
import { Named } from "@/components/marketing/agent-name";
import { cn } from "@/lib/utils";
import type { DemoScene } from "./hero-demo";
import { Chat, Checks, Choices, clickAt, DarkCall, DarkRow, Fields, Note, Opening, Panel, Player, Screen, Thread, Whisper, type SceneProps } from "./phone-kit";
import { AgentControls, Bubble, YourControls, slowed } from "./redial-scenes";
import { Caret, In, Waveform, clock, typed } from "./scenes";

// The heroes of /vs/*: one story per page (see landing-demo.tsx). They show
// only what Redial does; the other product is never drawn or judged.

/* -------------------------------------------- next to a full phone system */

function NobodyPicksUp({ t }: SceneProps) {
  return (
    <Opening t={t} tint="#9a3412" kicker="Harbor Supply" title="It rings. Someone has to answer." fix="{agent} picks up" fixSub="No one had to run to the phone." fixAt={3500}>
      {["Front desk", "Sales", "Warehouse"].map((n, i) => <DarkRow key={n} show={t > 300 + i * 700} icon={PhoneMissed} title={n} sub="No answer" right={`Ext. ${101 + i}`} />)}
      <DarkCall show={t > 2300} icon={PhoneIncoming} color="bg-orange-600" over="Still waiting" title="(480) 555-0122" sub="Wants to place an order" />
    </Opening>
  );
}
function ForwardFirst({ t }: SceneProps) {
  const row = (show: boolean, Icon: typeof Phone, a: string, b: string, on?: boolean) => <In show={show} className={cn("flex items-center gap-3 rounded-2xl border-2 bg-background p-4", on && "border-emerald-600 shadow-lg")}><span className={cn("flex size-11 items-center justify-center rounded-xl", on ? "bg-emerald-700 text-white" : "bg-muted")}><Icon className="size-5" /></span><span className="leading-tight"><span className="block font-semibold"><Named text={a} /></span><span className="text-xs text-muted-foreground">{b}</span></span></In>;
  return (
    <Screen title="Keep what you have" sub="Forward the calls you miss">
      {row(t > 300, Phone, "Your phone system", "Nothing changes")}
      <In show={t > 1100} className="flex flex-col items-center text-xs text-muted-foreground"><ArrowDown className="size-7 animate-bounce" />Missed calls</In>
      {row(t > 1700, Bot, "{agent} on Redial", "Answers and screens", true)}
      <In show={t > 2500} className="flex justify-center"><ArrowDown className="size-7 animate-bounce text-muted-foreground" /></In>
      {row(t > 3000, UsersRound, "Your team", "Gets the calls that matter")}
      <Note show={t > 4000} className="mt-auto">Your number stays the same</Note>
    </Screen>
  );
}
function OrderCall({ t }: SceneProps) {
  return (
    <Screen title="An assistant on every call" sub="{agent} finds out who and why">
      <Chat t={t} lines={[{ at: 300, who: "ai", text: "Harbor Supply, this is {agent}. Who's calling?" }, { at: 1500, who: "caller", name: "Mark Diaz", text: "Mark from Diaz Marine. I need 40 cleats by Friday." }, { at: 3200, who: "ai", text: "Got it. Let me get someone in sales." }]} />
      <Fields t={t} title="Caller" icon={User} className="mt-auto" fields={[{ label: "Name", value: "Mark Diaz", at: 1800 }, { label: "Company", value: "Diaz Marine", at: 2300 }, { label: "Needs", value: "40 cleats by Friday", at: 2900 }]} />
      <Note show={t > 4400} icon={PhoneForwarded}>Transferred to sales</Note>
    </Screen>
  );
}
function GuideOrder({ t }: SceneProps) {
  const sent = t > 3300;
  return (
    <Screen title="You're in control, live" sub={`Mark Diaz · ${clock(34 + t / 1000)}`}>
      <Chat t={t} lines={[{ at: 200, who: "caller", name: "Mark Diaz", text: "Can you get them here any sooner?" }, { at: 4300, who: "ai", text: "We can deliver Thursday morning. Does that help?" }]} />
      <div className="mt-auto" />
      <Panel show={t > 1100} icon={MessageSquareLock} title="Guide {agent} privately">
        <div className="flex items-end gap-2"><p className="min-h-10 flex-1 rounded-lg bg-muted px-3 py-2 text-[13px]">{typed("Offer Thursday morning delivery.", t, 1400, 24)}<Caret on={t > 1400 && !sent} /></p><span data-cursor="guide-send" className={cn("flex size-9 items-center justify-center rounded-full", sent ? "bg-emerald-700 text-white" : "bg-foreground text-background")}>{sent ? <Check className="size-4" /> : <Send className="size-4" />}</span></div>
        <p className="mt-2 text-[11px] text-muted-foreground">Mark can&apos;t hear this</p>
      </Panel>
      <AgentControls active="guide" />
    </Screen>
  );
}
function MoveWhenReady({ t }: SceneProps) {
  return (
    <Screen title="Move when you're ready" sub="Or just keep forwarding">
      <div className="rounded-3xl bg-foreground p-6 text-center text-background"><Hash className="mx-auto size-8" /><p className="mt-2 text-3xl font-semibold tabular-nums">(480) 555-0100</p><p className="mt-1 text-sm opacity-75">Your number, either way</p></div>
      <Choices cursor="Keep forwarding" picked={t > 2400 ? "Keep forwarding" : undefined} items={[{ icon: PhoneForwarded, title: "Keep forwarding", sub: "Use Redial with your system" }, { icon: Phone, title: "Port your number", sub: "Move it over later" }]} />
      <Panel show={t > 3000} icon={Check} title="Set up" className="mt-auto"><Checks t={t} at={3200} items={["Hours and greeting", "Call tree and transfers", "Fraud protection on"]} /></Panel>
    </Screen>
  );
}

/* ----------------------------------------------- next to AI call notes */

function TeamBusy({ t }: SceneProps) {
  return (
    <Opening t={t} tint="#581c87" kicker="Three people. Four calls." title="Who answers the fourth?" fix="{agent} does" fixSub="There's always a voice on the line." fixAt={3400}>
      <div className="grid grid-cols-3 gap-2">{["Kai", "Jo", "Sam"].map((n, i) => <In key={n} show={t > 300 + i * 500} className="rounded-2xl bg-white/10 py-4 text-center ring-1 ring-white/10"><Headset className="mx-auto size-7" /><p className="mt-2 font-medium">{n}</p><p className="text-xs text-white/65">On a call</p></In>)}</div>
      <DarkCall show={t > 1900} icon={PhoneIncoming} color="bg-purple-600" over="Call number four" title="(602) 555-0190" sub="A customer who needs help" />
    </Opening>
  );
}
function SetItUp({ t }: SceneProps) {
  return (
    <Screen title="Tell {agent} about you" sub="Working in minutes, not weeks">
      <Fields t={t} title="Your business" fields={[{ label: "Name", value: "Loop Bikes", at: 300 }, { label: "Hours", value: "Tue to Sun, 10 to 6", at: 1100 }, { label: "Services", value: "Repairs and rentals", at: 2100 }, { label: "Put through", value: "Race team, vendors", at: 3100 }]} />
      <span data-cursor="start" className={cn("rounded-xl py-3 text-center font-medium transition-colors", t > 4400 ? "bg-emerald-700 text-white" : "bg-foreground text-background")}>{t > 4400 ? "Answering calls" : "Start answering"}</span>
      <In show={t > 4700} className="flex flex-1 flex-col items-center justify-center"><span className="relative flex size-24 items-center justify-center rounded-full bg-foreground text-background"><span className="absolute inset-0 animate-ping rounded-full bg-foreground/20" /><Bot className="relative size-10" /></span><p className="mt-4 text-sm font-medium"><Named text="{agent} is on duty" /></p></In>
    </Screen>
  );
}
function TakeItOver({ t }: SceneProps) {
  const yours = t > 2600;
  return (
    <Screen title={yours ? "You're on the call" : "{agent} is talking"} sub={`Beth Lane · ${clock(26 + t / 1000)}`}>
      <Chat t={t} lines={[{ at: 200, who: "caller", name: "Beth Lane", text: "My race is tomorrow and my gears are slipping." }, { at: 1200, who: "ai", text: "Let me see if someone can help you today." }]} />
      <Note show={yours} icon={Check}>Same call. Beth never hung up.</Note>
      <Chat t={t} lines={[{ at: 3300, who: "you", text: "Hi Beth, it's Kai. Bring it by at 4." }, { at: 4600, who: "caller", name: "Beth Lane", text: "You saved my race!" }]} />
      <div className="mt-auto">{yours ? <YourControls /> : <AgentControls active={t > 2000 ? "takeover" : undefined} />}</div>
    </Screen>
  );
}
function WrittenUp({ t }: SceneProps) {
  return (
    <Screen title="The whole call, written up" sub="Beth Lane · 2:48">
      <Player t={t} from={300} />
      <Panel show={t > 900} icon={FileText} title="Transcript"><div className="space-y-2 text-[13px]"><p><b>Beth</b> My gears are slipping.</p><p><b>Kai</b> Bring it by at 4.</p></div></Panel>
      <Panel show={t > 2100} icon={Check} title="Action items"><Checks t={t} at={2400} items={["Save the 4:00 spot for Beth", "Check cable and shifter"]} /></Panel>
      <Note show={t > 4000} tone="dark" icon={UsersRound} className="mt-auto">Shared with the shop</Note>
    </Screen>
  );
}
function TreeAndChecks({ t }: SceneProps) {
  return (
    <Screen title="More than an answer" sub="Built in from the start">
      {[[GitBranch, "Call tree", "Menus, hours and transfers"], [ShieldCheck, "Scam protection", "Suspicious callers are checked"], [PhoneForwarded, "Transfers", "With a heads-up first"], [Clock, "Callbacks", "So no one is forgotten"]].map(([I, a, b], i) => { const Icon = I as typeof Phone; return (
        <In key={String(a)} show={t > 300 + i * 900} className="flex items-center gap-4 rounded-2xl border bg-background p-4 shadow-sm"><span className="flex size-12 items-center justify-center rounded-xl bg-purple-700 text-white"><Icon className="size-6" /></span><span className="flex-1 leading-tight"><span className="block font-semibold">{String(a)}</span><span className="text-[13px] text-muted-foreground">{String(b)}</span></span><Check className="size-5 text-emerald-600" /></In>
      ); })}
      <Note show={t > 4200} className="mt-auto">On your line today</Note>
    </Screen>
  );
}

/* ------------------------------------------------ next to a second number */

function ShouldI({ t }: SceneProps) {
  return (
    <Opening t={t} tint="#14532d" kicker="It's ringing again" title="Should I pick up?" fix="{agent} picks up for you" fixSub="No guessing. No interruptions.">
      <div className="flex flex-col items-center py-10"><span className="relative flex size-32 items-center justify-center rounded-full bg-emerald-700"><span className="absolute inset-0 animate-ping rounded-full bg-emerald-600/40" /><PhoneIncoming className="relative size-14" /></span><p className="mt-8 text-2xl font-semibold">(520) 555-0147</p><p className="text-sm text-white/65">Not in your contacts</p></div>
    </Opening>
  );
}
function TwoLanes({ t }: SceneProps) {
  return (
    <Screen title="Family first" sub="Everyone else gets asked">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2.5"><p className="text-center text-sm font-semibold">VIP</p>{["Mom", "Alex", "School"].map((n, i) => <In key={n} show={t > 300 + i * 700} className="rounded-2xl border-2 border-emerald-600 bg-background p-4 text-center"><Star className="mx-auto size-6 text-emerald-600" /><p className="mt-2 font-semibold">{n}</p><p className="text-xs text-muted-foreground">Rings you</p></In>)}</div>
        <div className="space-y-2.5"><p className="text-center text-sm font-semibold">Unknown</p>{["Delivery", "Solar sales", "New number"].map((n, i) => <In key={n} show={t > 600 + i * 700} className="rounded-2xl border-2 bg-background p-4 text-center"><Bot className="mx-auto size-6" /><p className="mt-2 font-semibold">{n}</p><p className="text-xs text-muted-foreground"><Named text="{agent} asks" /></p></In>)}</div>
      </div>
      <Note show={t > 3400} className="mt-auto">You choose who skips the line</Note>
    </Screen>
  );
}
function WordCheck({ t }: SceneProps) {
  return (
    <Screen title="Family has a secret word" sub="Fakes don't know it">
      <Chat t={t} lines={[{ at: 300, who: "caller", name: "“Cousin Joe”", text: "It's Joe. I lost my wallet, can you wire money?" }, { at: 1800, who: "ai", text: "Sure, Joe. What's the family code word?" }, { at: 3100, who: "caller", name: "“Cousin Joe”", text: "I forgot it. Just hurry!" }]} />
      <div className="flex flex-1 items-center justify-center"><span className={cn("flex size-28 items-center justify-center rounded-full transition-all duration-700", t > 4000 ? "scale-110 bg-red-600 text-white" : "bg-muted")}>{t > 4000 ? <ShieldX className="size-12" /> : <ShieldCheck className="size-12" />}</span></div>
      <Note show={t > 4300} tone="bad" icon={ShieldX}>Likely scam. The call is stopped.</Note>
    </Screen>
  );
}
function NoVoicemail({ t }: SceneProps) {
  const swap = t > 2200;
  return (
    <Screen title={swap ? "A summary you can read" : "A long voicemail"} sub={swap ? "Five seconds" : "Two minutes of rambling"}>
      <div className={cn("rounded-2xl border bg-background p-4 transition-all duration-700", swap && "scale-95 opacity-40")}><p className="flex items-center gap-2 text-sm font-semibold"><Voicemail className="size-4" /> Voicemail · 2:04</p><div className="mt-3 flex"><Waveform bars={34} live={!swap} /></div><p className="mt-3 text-xs text-muted-foreground">&ldquo;Um, hi, so, I was calling because…&rdquo;</p></div>
      <In show={swap} className="flex justify-center"><ArrowDown className="size-7" /></In>
      <Panel show={t > 2700} icon={FileText} title="Delivery driver"><p className="min-h-12 text-[15px]">{typed("Your package is at the side gate. No signature needed.", t, 2900, 34)}<Caret on={t < 4600} /></p></Panel>
      <Note show={t > 4800} className="mt-auto">Nothing else to do</Note>
    </Screen>
  );
}
function GrabIt({ t }: SceneProps) {
  const yours = t > 2800;
  return (
    <Screen title="Take over any time" sub={`Book club · ${clock(15 + t / 1000)}`}>
      <Chat t={t} lines={[{ at: 200, who: "caller", name: "Helen", text: "It's Helen from book club. Is Pat around?" }, { at: 1200, who: "ai", text: "I'll check for you, Helen." }]} />
      <In show={yours}><Bubble who="you">Helen! So glad you called.</Bubble></In>
      <div className="mt-auto flex w-40 self-center"><Waveform live bars={20} /></div>
      {yours ? <YourControls /> : <AgentControls active={t > 2200 ? "takeover" : undefined} />}
    </Screen>
  );
}

/* ---------------------------------------------- next to answering services */

function WatchLive({ t }: SceneProps) {
  return (
    <Screen title="See the call as it happens" sub={`Live · ${clock(8 + t / 1000)}`}>
      <Chat t={t} lines={[{ at: 300, who: "caller", name: "Owen Reyes", text: "Hi, I'd like to plan a party for 30." }, { at: 1700, who: "ai", text: "Sounds fun! What date are you thinking?" }, { at: 3200, who: "caller", name: "Owen Reyes", text: "May 9th, in the garden room." }]} />
      <div className="flex flex-1 flex-col items-center justify-center"><span className={cn("flex size-24 items-center justify-center rounded-full transition-colors", t > 2300 ? "bg-sky-700 text-white" : "bg-muted")}><Headphones className="size-10" /></span><In show={t > 2400} className="mt-3 text-sm font-medium">You&apos;re listening in</In></div>
      <AgentControls active={t > 2300 ? "listen" : undefined} />
    </Screen>
  );
}
function NudgeLive({ t }: SceneProps) {
  const sent = t > 2900;
  return (
    <Screen title="Whisper to your assistant" sub="The caller never hears it">
      <Panel icon={MessageSquareLock} title="Private note to {agent}"><p className="min-h-12 text-[15px]">{typed("Garden room is open that night. Offer the spring menu.", t, 300, 28)}<Caret on={!sent} /></p><span data-cursor="note" className={cn("mt-3 block rounded-xl py-3 text-center text-sm font-medium", sent ? "bg-emerald-700 text-white" : "bg-foreground text-background")}>{sent ? "Delivered" : "Send"}</span></Panel>
      <div className="mt-auto"><Chat t={t} lines={[{ at: 3700, who: "ai", text: "Good news, the garden room is open! Would you like our spring menu?" }, { at: 5100, who: "caller", name: "Owen Reyes", text: "Yes, that's perfect." }]} /></div>
    </Screen>
  );
}
function LiveAgent({ t }: SceneProps) {
  return (
    <Screen title="Want a person? Add one." sub="Live Agents, when a call needs them">
      <Choices cursor="Camila" picked={t > 2000 ? "Camila" : undefined} items={[{ icon: Headset, title: "Camila", sub: "Events · English and Spanish" }, { icon: Headset, title: "Andre", sub: "Sales · evenings" }, { icon: Headset, title: "Ruth", sub: "Scheduling · weekdays" }]} />
      <div className="mt-auto" />
      <Whisper show={t > 2700} done={t > 4600} who="Camila" text="Owen Reyes, a party of 30 on May 9th." />
      <Note show={t > 5100} icon={Headset}>Camila has the call</Note>
    </Screen>
  );
}
function ChangeIt({ t }: SceneProps) {
  const rows = [["Closed Monday for the holiday", 600], ["Mention the spring menu", 1700], ["Send parties to Camila", 2800]] as const;
  return (
    <Screen title="Change it yourself" sub="No ticket. No waiting.">
      {rows.map(([n, at]) => { const on = t > at + 500; return <div key={n} className="flex items-center gap-3 rounded-2xl border bg-background p-4"><span className="flex-1 text-sm font-medium">{n}</span><span className={cn("flex h-7 w-12 items-center rounded-full p-1 transition-colors duration-300", on ? "bg-emerald-700" : "bg-muted-foreground/30")}><span className={cn("size-5 rounded-full bg-white shadow transition-transform duration-300", on && "translate-x-5")} /></span></div>; })}
      <Panel show={t > 3900} icon={Bot} title="{agent} already knows"><p className="text-[13px] text-muted-foreground">&ldquo;We&apos;re closed Monday, but I can help you plan now.&rdquo;</p></Panel>
      <Note show={t > 4800} className="mt-auto">Live on the next call</Note>
    </Screen>
  );
}
function PartyText({ t }: SceneProps) {
  return <Thread t={t} name="Owen Reyes" sub="From your business number" color="bg-rose-700" draft="Hi Owen! Garden room, May 9th, party of 30. Here's the spring menu." sentAt={2700} after={[{ at: 4000, text: "Wow, that was fast!" }]} />;
}

const set = (s: DemoScene[]) => s.map(slowed);
export const COMPARE_DEMOS: Record<string, DemoScene[]> = {
  ringcentral: set([
    { label: "No answer", ms: 5200, Scene: NobodyPicksUp, screen: "dark" }, { label: "Forward", ms: 5200, Scene: ForwardFirst, screen: "light" },
    { label: "Answered", ms: 5800, Scene: OrderCall, screen: "light" }, { label: "Guide live", ms: 6000, Scene: GuideOrder, screen: "light", cursor: clickAt("guide-send", 3300) },
    { label: "Your number", ms: 5600, Scene: MoveWhenReady, screen: "light", cursor: clickAt("choice", 2400) },
  ]),
  dialpad: set([
    { label: "All busy", ms: 5200, Scene: TeamBusy, screen: "dark" }, { label: "Set up", ms: 6200, Scene: SetItUp, screen: "light", cursor: clickAt("start", 4400) },
    { label: "Take over", ms: 6000, Scene: TakeItOver, screen: "light", cursor: clickAt("takeover", 2000) }, { label: "Written up", ms: 5400, Scene: WrittenUp, screen: "light" },
    { label: "Built in", ms: 5400, Scene: TreeAndChecks, screen: "light" },
  ]),
  "google-voice": set([
    { label: "Ringing", ms: 5000, Scene: ShouldI, screen: "dark" }, { label: "Family first", ms: 4800, Scene: TwoLanes, screen: "light" },
    { label: "Code word", ms: 5800, Scene: WordCheck, screen: "light" }, { label: "Summary", ms: 6000, Scene: NoVoicemail, screen: "light" },
    { label: "Take over", ms: 5200, Scene: GrabIt, screen: "light", cursor: clickAt("takeover", 2200) },
  ]),
  "smith-ai": set([
    { label: "Listen live", ms: 5600, Scene: WatchLive, screen: "light", cursor: clickAt("listen", 2300) }, { label: "Guide", ms: 6400, Scene: NudgeLive, screen: "light", cursor: clickAt("note", 2900) },
    { label: "Live Agent", ms: 6400, Scene: LiveAgent, screen: "light", cursor: clickAt("choice", 2000) }, { label: "Change it", ms: 5800, Scene: ChangeIt, screen: "light" },
    { label: "Follow up", ms: 5600, Scene: PartyText, screen: "light", cursor: clickAt("send-text", 2700) },
  ]),
};
