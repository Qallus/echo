import { Backpack, Banknote, Briefcase, Bus, CalendarCheck, Coffee, FileText, Headset, House, Moon, Pause, Plane, Sun, Wifi } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DemoScene } from "./hero-demo";
import { clickAt, Panel, Player, type SceneProps } from "./phone-kit";
import { Caret, In, typed } from "./scenes";
import { scene, story } from "./story";

// The heroes of the Live Agent pages (/live-agents/for/*).

const Row = ({ show, icon: Icon, title, sub, right, on }: { show: boolean; icon: typeof Sun; title: string; sub: string; right?: string; on?: boolean }) => (
  <In show={show} className={cn("flex items-center gap-3 rounded-2xl border bg-background p-4 shadow transition-colors", on && "border-emerald-700 ring-1 ring-emerald-700")}>
    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-full text-white", on ? "bg-emerald-700" : "bg-foreground text-background")}><Icon className="size-5" /></span>
    <span className="min-w-0 flex-1 leading-tight"><span className="block text-sm font-semibold">{title}</span><span className="text-xs text-muted-foreground">{sub}</span></span>
    {right && <span className="text-xs font-medium">{right}</span>}
  </In>
);

function Switch({ t }: SceneProps) {
  const on = t > 2200;
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6">
      <span data-cursor="now" className={cn("flex h-20 w-40 rounded-full p-2 transition-colors duration-500", on ? "bg-emerald-600" : "bg-zinc-400")}><span className={cn("size-16 rounded-full bg-white shadow transition-transform duration-500", on && "translate-x-20")} /></span>
      <p className="text-2xl font-semibold">{on ? "Available now" : "Offline"}</p>
    </div>
  );
}
const switchOn = (note: string): DemoScene => ({ ...scene("Switch on", "Ready when you are", "One switch, and you're open", Switch, { at: 3000, text: note }), cursor: clickAt("now", 2200) });

function Call({ t, business, why, script }: SceneProps & { business: string; why: string; script: string }) {
  return (
    <>
      <Panel show={t > 300} icon={Headset} title={business}><p className="text-xs text-muted-foreground">Redial captured</p><p className="text-sm font-medium">{why}</p></Panel>
      <Panel show={t > 1500} icon={FileText} title="How to answer"><p className="text-sm">{typed(script, t, 1800, 32)}<Caret on={t > 1800 && t < 5000} /></p></Panel>
      <div className="mt-auto grid grid-cols-2 gap-2 text-center text-sm"><span className="rounded-xl bg-muted py-3">Voicemail</span><span className={cn("rounded-xl py-3 text-white transition-colors", t > 4300 ? "bg-emerald-700" : "bg-emerald-600")}>{t > 4300 ? "On the call" : "Answer"}</span></div>
    </>
  );
}
const call = (business: string, why: string, script: string): DemoScene => scene("A call", "You know why they called", "Before you say hello", ({ t }) => <Call t={t} business={business} why={why} script={script} />);

// Moms: the sun crosses the day, with work between the buses.
function SchoolDay({ t }: SceneProps) {
  const k = Math.min(1, t / 4200);
  return (
    <>
      <div className="relative h-40 overflow-hidden rounded-3xl bg-gradient-to-b from-sky-300 to-sky-100 dark:from-sky-800 dark:to-sky-950">
        <Sun className="absolute size-12 fill-amber-400 text-amber-500" style={{ left: `${6 + k * 72}%`, top: `${58 - Math.sin(k * Math.PI) * 48}%` }} />
        <House className="absolute bottom-2 left-1/2 size-20 -translate-x-1/2 fill-white text-rose-800" strokeWidth={1.25} />
      </div>
      <Row show={t > 400} icon={Bus} title="Drop-off" sub="Phone off" right="8:15" />
      <Row show={t > 1400} icon={Headset} title="Taking calls" sub="You picked these hours" right="9 to 2" on={t > 1800} />
      <Row show={t > 2800} icon={Bus} title="Pickup" sub="Phone off" right="2:45" />
    </>
  );
}

function Week({ t, days }: SceneProps & { days: [string, string, boolean][] }) {
  return <div className="space-y-2">{days.map(([d, h, on], i) => <In key={d} show={t > 250 + i * 400} className={cn("flex items-center justify-between rounded-xl px-4 py-3 text-sm", on ? "bg-emerald-700 text-white" : "bg-muted")}><span className="font-semibold">{d}</span><span>{h}</span></In>)}</div>;
}

// Extra income: the offer shows the pay first. Example numbers only.
function Offer({ t }: SceneProps) {
  return (
    <>
      <Panel show={t > 300} icon={Briefcase} title="Offer from a business"><p className="text-sm">Saturday shift, 9 to 1</p><p className="mt-1 text-xs text-muted-foreground">Example: you set $30 an hour</p></Panel>
      <div className="rounded-3xl bg-foreground p-6 text-center text-background"><Banknote className="mx-auto size-9" /><p className="mt-2 text-sm opacity-75">Your take-home is shown</p><p className="mt-1 text-2xl font-semibold">before you say yes</p></div>
      <span data-cursor="yes" className={cn("mt-auto rounded-xl py-3 text-center text-sm font-medium transition-colors", t > 3600 ? "bg-emerald-700 text-white" : "bg-muted")}>{t > 3600 ? "Accepted" : "Accept offer"}</span>
    </>
  );
}

// Nomads: the plane hops, the client stays.
function Hop({ t }: SceneProps) {
  const places = [["Phoenix", 12, 70], ["Austin", 45, 30], ["Miami", 80, 62]] as const;
  const i = Math.min(2, Math.floor(t / 1800)), f = Math.min(1, (t % 1800) / 1500), a = places[i], b = places[Math.min(2, i + 1)];
  return (
    <>
      <div className="relative h-60 overflow-hidden rounded-3xl bg-teal-900">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full" fill="none" stroke="white" strokeOpacity={0.5} strokeWidth={0.8} strokeDasharray="3 3" aria-hidden><path d="M12 70 L45 30 L80 62" vectorEffect="non-scaling-stroke" /></svg>
        {places.map(([n, x, y], j) => <span key={n} className={cn("absolute flex -translate-x-1/2 flex-col items-center text-xs text-white transition-opacity", j <= i ? "opacity-100" : "opacity-60")} style={{ left: `${x}%`, top: `${y}%` }}><span className={cn("size-3 rounded-full", j <= i ? "bg-amber-300" : "bg-white/60")} />{n}</span>)}
        <span className="absolute flex size-10 -translate-x-1/2 -translate-y-full items-center justify-center rounded-full bg-white text-teal-900" style={{ left: `${a[1] + (b[1] - a[1]) * f}%`, top: `${a[2] + (b[2] - a[2]) * f}%` }}><Plane className="size-5" /></span>
      </div>
      <Row show={t > 600} icon={Briefcase} title="Desert Air" sub="Monthly client" right="Still yours" on={t > 3800} />
    </>
  );
}

// Playbook: what the business writes opens on the agent's screen.
function Write({ t }: SceneProps) {
  const s = "Thanks for calling Desert Air! Ask for the address first. Never quote a repair price.";
  return <Panel icon={FileText} title="Your script"><p className="min-h-32 text-[15px] leading-relaxed">{typed(s, t, 400, 26)}<Caret on={t < 4200} /></p></Panel>;
}

export const AGENT_DEMOS: Record<string, DemoScene[]> = {
  "stay-at-home-moms": story(
    scene("The day", "Your day, your way", "Work fits in the middle", SchoolDay, { at: 3800, text: "Home in time for everything" }),
    switchOn("Calls can reach you"),
    call("Little Sprout Garden Shop", "Wants to order flowers", "Little Sprout, how can I brighten your day?"),
    scene("Day off", "Sick day? No problem.", "Pause your listing", ({ t }) => <><div className="flex flex-1 items-center justify-center"><span className={cn("flex size-32 items-center justify-center rounded-full transition-colors duration-700", t > 1600 ? "bg-amber-500 text-zinc-950" : "bg-emerald-700 text-white")}>{t > 1600 ? <Pause className="size-14" /> : <Headset className="size-14" />}</span></div><Row show={t > 2200} icon={House} title="Listing paused" sub="New bookings wait until you're back" /></>),
  ),
  "extra-income": story(
    scene("Free hours", "Find your free hours", "Around the job you have", ({ t }) => <Week t={t} days={[["Mon", "Day job", false], ["Tue", "6 to 9 PM", true], ["Wed", "Day job", false], ["Thu", "6 to 9 PM", true], ["Fri", "Off", false], ["Sat", "9 AM to 1 PM", true], ["Sun", "Off", false]]} />, { at: 3600, text: "Your week, filled in" }),
    { ...scene("Offer", "See your pay first", "On every offer", Offer), cursor: clickAt("yes", 3600) },
    call("Ridge Plumbing", "Leaky faucet, not urgent", "Ridge Plumbing, how can I help tonight?"),
    scene("Your voice", "Your voice gets you booked", "Businesses listen before they choose", ({ t }) => <><Player t={t} from={600} /><Row show={t > 1600} icon={Headset} title="Greeting" sub="A short clip you record" /><Row show={t > 2500} icon={CalendarCheck} title="New message" sub="A business wants to talk" on={t > 3000} /></>),
  ),
  "digital-nomads": story(
    scene("Travel", "New city, same clients", "Your desk goes with you", Hop, { at: 4700, text: "Only the view changed" }),
    scene("Set up", "Set up in a minute", "Laptop, headset, quiet room", ({ t }) => <><Row show={t > 300} icon={Backpack} title="Unpack" sub="Laptop and headset" right={t > 900 ? "Done" : ""} on={t > 900} /><Row show={t > 1200} icon={Wifi} title="Test the internet" sub="Before you go on" right={t > 2100 ? "Done" : ""} on={t > 2100} /><Row show={t > 2400} icon={Coffee} title="Quiet room" sub="So callers hear only you" right={t > 3200 ? "Done" : ""} on={t > 3200} /></>, { at: 3800, text: "Ready for calls" }),
    call("Canyon Auto", "Needs new tires", "Canyon Auto, this is Jamie!"),
    scene("Time zones", "Their night, your morning", "Hours that work for both", ({ t }) => <div className="grid flex-1 grid-cols-2 gap-3 pb-4">{([["Client", "9:00 PM", Moon, "bg-indigo-950"], ["You", "Morning", Sun, "bg-sky-700"]] as const).map(([n, h, Icon, bg], i) => <In key={n} show={t > 400 + i * 1200} className={cn("flex h-72 flex-col items-center justify-center gap-3 rounded-3xl text-white", bg)}><Icon className="size-14" /><span className="text-sm">{n}</span><span className="text-xl font-semibold">{h}</span></In>)}</div>, { at: 3200, text: "After hours, covered" }),
  ),
  "agent-desk": story(
    switchOn("Keep this page open"),
    call("Desert Air", "AC is blowing warm air", "Thanks for calling Desert Air, this is Jamie."),
    call("Canyon Auto", "Needs new tires", "Canyon Auto, how can I help?"),
  ).map((s, i) => (i === 2 ? { ...s, label: "Next client" } : s)),
  "business-playbook": story(
    scene("You write", "Write it once", "In your own words", Write, { at: 4300, text: "Sent with your booking" }),
    call("Desert Air", "AC is blowing warm air", "Thanks for calling Desert Air! Ask for the address first. Never quote a repair price."),
  ),
};
