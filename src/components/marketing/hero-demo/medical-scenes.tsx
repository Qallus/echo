import { CalendarCheck, CircleHelp, Clock, CreditCard, DoorOpen, FileText, Heart, HeartHandshake, MapPin, Moon, Phone, Smile, Stethoscope, User, UsersRound } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DemoScene } from "./hero-demo";
import { Chat, type SceneProps } from "./phone-kit";
import { In } from "./scenes";
import { busy, ring, scene, story, talk, text } from "./story";

// The heroes of the medical pages, which are drafts (see industries.ts). No
// scene shows a health detail: only names, numbers and times.

// Dentists: a smile fills in as the open times do.
function SmileFill({ t }: SceneProps) {
  const n = Math.min(8, Math.floor(t / 450));
  return (
    <div className="rounded-3xl bg-cyan-900 p-6">
      <Smile className="mx-auto mb-5 size-14 text-cyan-200" />
      <div className="grid grid-cols-4 gap-2">{["8:00", "9:00", "10:00", "11:00", "1:00", "2:00", "3:00", "4:00"].map((h, i) => <span key={h} className={cn("flex h-16 items-center justify-center rounded-t-lg rounded-b-3xl text-xs font-semibold transition-colors duration-500", i < n ? "bg-white text-cyan-900" : "bg-white/15 text-white")}>{h}</span>)}</div>
    </div>
  );
}

// Chiropractors: the spine lines up.
function Align({ t }: SceneProps) {
  const off = [22, -18, 26, -24, 18, -20, 14];
  const k = Math.max(0, 1 - Math.max(0, t - 900) / 2200);
  return (
    <div className="flex flex-col items-center gap-2 rounded-3xl border bg-emerald-500/10 py-6">
      {off.map((x, i) => <span key={i} className="h-7 rounded-full bg-emerald-700" style={{ width: 70 + i * 7, transform: `translateX(${x * k}px)` }} />)}
    </div>
  );
}

// General practices: the hold line empties.
function HoldLine({ t }: SceneProps) {
  const left = Math.max(0, 9 - Math.floor(t / 480));
  return (
    <>
      <div className="rounded-3xl bg-blue-900 p-6 text-center text-white"><p className="text-6xl font-semibold tabular-nums">{left}</p><p className="mt-1 text-sm text-white/75">on hold</p></div>
      <div className="grid grid-cols-5 gap-3">{Array.from({ length: 10 }, (_, i) => <span key={i} className={cn("flex size-12 items-center justify-center rounded-full transition-all duration-500", i < left ? "bg-red-600 text-white" : "bg-emerald-700 text-white")}>{i < left ? <Phone className="size-5" /> : <CalendarCheck className="size-5" />}</span>)}</div>
    </>
  );
}

// Addiction treatment: a light left on at night.
function LightOn({ t }: SceneProps) {
  const on = t > 1000;
  return (
    <div className="relative flex h-80 items-end justify-center overflow-hidden rounded-3xl bg-slate-950">
      <Moon className="absolute top-6 right-6 size-8 text-white/70" />
      <span className={cn("absolute -bottom-20 size-80 rounded-full bg-amber-300/40 blur-3xl transition-opacity duration-1000", on ? "opacity-100" : "opacity-0")} />
      <DoorOpen className={cn("relative mb-6 size-36 transition-colors duration-1000", on ? "text-amber-200" : "text-white/25")} strokeWidth={1} />
      <In show={t > 2200} className="absolute inset-x-6 top-24 text-center text-lg font-semibold text-white">You called the right place.</In>
    </div>
  );
}

// Addiction treatment: try one person, then the next.
function Calm({ t }: SceneProps) {
  return (
    <>
      <Chat t={t} lines={[{ at: 300, who: "ai", text: "I'm here. I'll get a person for you now." }]} />
      {([["Maya", "No answer", 1300], ["Theo", "No answer", 2300], ["Grace", "Connected", 3300]] as const).map(([n, s, at]) => (
        <In key={n} show={t > at} className={cn("flex items-center gap-3 rounded-2xl border-2 bg-background p-4", s === "Connected" && "border-emerald-600")}><span className={cn("flex size-10 items-center justify-center rounded-full text-white", s === "Connected" ? "bg-emerald-700" : "bg-zinc-500")}><User className="size-5" /></span><span className="flex-1 font-semibold">{n}</span><span className="text-xs">{s}</span></In>
      ))}
    </>
  );
}

export const MEDICAL_DEMOS: Record<string, DemoScene[]> = {
  dentists: story(
    busy({ label: "Front desk", tint: "#155e75", color: "bg-cyan-600", kicker: "Bright Dental", title: "The desk is full", rows: [[UsersRound, "Check-in", "Three waiting"], [CreditCard, "Check-out", "Two in line"]], over: "New patient", from: "(480) 555-0114", sub: "First call", fixSub: "The first call gets an answer." }),
    talk({ label: "Basics", title: "Just the basics", sub: "A name, a number and a time", lines: [["Iris Cole", "Are you taking new patients?"], ["ai", "Yes! When can we call you back?"], ["Iris Cole", "Today at noon."]], form: "Callback", icon: CalendarCheck, fields: [["Name", "Iris Cole"], ["Number", "(480) 555-0114"], ["Call at", "Noon"]] }),
    scene("Schedule", "Open times fill up", "Your team confirms each one", SmileFill, { at: 4000, text: "A full day" }),
    text({ name: "Iris Cole", color: "bg-cyan-700", draft: "Hi Iris, this is Bright Dental. We'll call you at noon. Talk soon!", reply: "Thank you!" }),
  ),
  chiropractors: story(
    busy({ label: "Hands full", tint: "#065f46", color: "bg-emerald-600", kicker: "In the room", title: "Your hands are busy", rows: [[Clock, "Next patient", "In 5 minutes"]], over: "New caller", from: "(602) 555-0140", sub: "Has a question", fixSub: "No stopping to grab the phone." }),
    scene("In line", "Everything lines up", "Calls and callbacks, in order", Align, { at: 3400, text: "No calls missed" }),
    talk({ label: "Questions", title: "Easy questions, answered", sub: "So your desk can greet people", lines: [["Max Vale", "Where do I park?"], ["ai", "Free parking is behind the building."], ["Max Vale", "Great. Can someone call me?"]], form: "Callback", icon: MapPin, fields: [["Name", "Max Vale"], ["Call at", "3:30 PM"]] }),
    text({ name: "Max Vale", color: "bg-emerald-700", draft: "Hi Max! Here's our address. We'll call you at 3:30.", reply: "Perfect." }),
  ),
  "medical-practices": story(
    busy({ label: "Monday", tint: "#1e3a8a", color: "bg-blue-600", kicker: "Monday, 8:00", title: "Every line is lit", rows: [[Phone, "On hold", "Nine callers"], [UsersRound, "Front window", "Four people"]], over: "One more call", from: "(623) 555-0127", sub: "Needs a time", fixSub: "No hold music. Just help." }),
    scene("Hold line", "Watch the hold line empty", "Each caller gets a time", HoldLine),
    ring({ label: "Right desk", title: "The right desk", sub: "Sorted before staff pick up", lines: [["Ada Wynn", "I have a question on my bill."], ["ai", "I'll get billing for you."]], choices: [{ icon: CreditCard, title: "Billing", sub: "Free now" }, { icon: Stethoscope, title: "Scheduling", sub: "Busy" }, { icon: FileText, title: "Records", sub: "Opens at 10" }], who: "Billing", text: "Ada Wynn, about a bill." }),
    scene("Answers", "Everyday answers", "From what you tell {agent}", ({ t }) => <Chat t={t} lines={[{ at: 300, who: "caller", name: "Caller", text: "When do you close?" }, { at: 1300, who: "ai", text: "We're open until 5:00 today." }, { at: 2400, who: "caller", name: "Caller", text: "Where do I get the forms?" }, { at: 3400, who: "ai", text: "They're on our website, under Forms." }]} />),
  ),
  "addiction-treatment": story(
    scene("2 AM", "Someone is calling", "2:14 AM", LightOn),
    scene("A person", "A person, right away", "If one can't answer, the next one rings", Calm),
    talk({ label: "Safe", title: "Takes very little", sub: "Only what the caller is okay with", lines: [["ai", "What should we call you?"], ["Caller", "Just J."], ["ai", "Is it safe to call you back here?"]], form: "Callback", icon: HeartHandshake, fields: [["Name", "J."], ["Safe number", "Yes"], ["Call at", "9:00 AM"]] }),
    ring({ label: "Admissions", title: "Put through gently", sub: "Your team knows it's a first call", lines: [["ai", "Grace is on her way to the phone."]], choices: [{ icon: Heart, title: "Grace", sub: "Admissions, tonight" }, { icon: CircleHelp, title: "Crisis steps", sub: "The words you wrote" }], who: "Grace", text: "A first call. Wants to talk." }),
  ),
};
