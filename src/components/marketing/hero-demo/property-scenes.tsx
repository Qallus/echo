import { Banknote, Building2, CalendarCheck, Camera, Clock, FileSignature, FileText, FolderOpen, Handshake, House, Landmark, Lock, MapPin, PenLine, Ruler, ShieldCheck, ShieldX, Star, User, UsersRound } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DemoScene } from "./hero-demo";
import { Panel, type SceneProps } from "./phone-kit";
import { In } from "./scenes";
import { busy, ring, scene, story, talk, text } from "./story";

// The heroes of the real estate pages: lending, brokerages, appraisal and
// title (see landing-demo.tsx).

// Loan officers: partners take the fast lane.
function FastLane({ t }: SceneProps) {
  const lane = (at: number) => `${Math.min(76, Math.max(0, (t - at) / 18))}%`;
  return (
    <div className="space-y-4">
      {([["Referral partner", Star, 400, "Rings you", "bg-emerald-700"], ["New borrower", House, 1200, "Answered by {agent}", "bg-indigo-700"], ["Ad sales", ShieldX, 2000, "Screened", "bg-red-600"]] as const).map(([n, Icon, at, end, color], i) => (
        <div key={n} className="rounded-2xl border bg-background p-4">
          <p className="mb-2 flex justify-between text-sm font-semibold">{n}<span className={cn("text-xs font-medium text-muted-foreground transition-opacity", t > at + 1500 ? "opacity-100" : "opacity-0")}>{end.replace("{agent}", "your assistant")}</span></p>
          <div className="relative h-11 rounded-full bg-muted"><span className={cn("absolute top-0.5 flex size-10 items-center justify-center rounded-full text-white", color)} style={{ left: i === 2 ? `min(30%, ${lane(at)})` : lane(at) }}><Icon className="size-5" /></span></div>
        </div>
      ))}
    </div>
  );
}

// Loan officers: what the assistant never takes.
function KeepOut({ t }: SceneProps) {
  return (
    <div className="space-y-3">
      {([["Loan type", true], ["Price range", true], ["Social Security number", false], ["Bank account number", false]] as const).map(([n, ok], i) => (
        <In key={n} show={t > 400 + i * 800} className={cn("flex items-center gap-3 rounded-2xl border-2 bg-background p-4", ok ? "border-emerald-600" : "border-red-600")}><span className={cn("flex size-10 items-center justify-center rounded-full text-white", ok ? "bg-emerald-700" : "bg-red-600")}>{ok ? <FileText className="size-5" /> : <Lock className="size-5" />}</span><span className="flex-1 text-sm font-semibold">{n}</span><span className="text-xs">{ok ? "Takes it" : "Won't take it"}</span></In>
      ))}
    </div>
  );
}

// Brokerages: the office lights the right window.
function Office({ t }: SceneProps) {
  const names = ["Ana", "Bo", "Cy", "Dee", "Eli", "Fay", "Gus", "Hana", "Ivy"];
  const on = t > 2000;
  return (
    <div className="rounded-t-3xl bg-teal-900 p-4 pb-0 text-white">
      <p className="mb-3 text-center text-sm font-semibold">Summit Realty</p>
      <div className="grid grid-cols-3 gap-2.5">
        {names.map((n, i) => <div key={n} className={cn("flex h-16 flex-col items-center justify-center rounded-lg text-xs transition-all duration-700", on && i === 4 ? "scale-110 bg-amber-300 font-semibold text-zinc-900" : i % 2 ? "bg-white/10" : "bg-white/20")}><User className="size-5" />{n}</div>)}
      </div>
      <div className="mx-auto mt-4 h-12 w-14 rounded-t-lg bg-zinc-950" />
    </div>
  );
}

// Appraisers: a house measured, side by side.
function Measure({ t }: SceneProps) {
  const w = Math.min(100, t / 18), h = Math.min(100, Math.max(0, (t - 1200) / 18));
  return (
    <div className="relative rounded-3xl border bg-sky-500/10 px-10 pt-14 pb-12">
      <House className="mx-auto size-44 text-indigo-800 dark:text-indigo-300" strokeWidth={1} />
      <span className="absolute bottom-7 left-10 h-1 rounded bg-red-600" style={{ width: `calc((100% - 5rem) * ${w / 100})` }} /><span className="absolute right-6 bottom-12 w-1 rounded bg-red-600" style={{ height: `calc((100% - 6.5rem) * ${h / 100})` }} />
      <In show={t > 1900} className="absolute bottom-2 left-1/2 -translate-x-1/2 text-xs font-semibold">48 ft</In>
      <In show={t > 3100} className="absolute top-4 right-3 text-xs font-semibold">22 ft</In>
      <span className={cn("absolute top-4 left-4 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-white transition-colors", t > 2400 ? "bg-emerald-700" : "bg-foreground text-background")}><Ruler className="size-3.5" />{t > 2400 ? "Call answered" : "Phone is ringing"}</span>
    </div>
  );
}

// Appraisers: writing time is protected.
function QuietDay({ t }: SceneProps) {
  return (
    <div className="space-y-3">
      {([["9 to 11", "Inspection", MapPin, false], ["11:00", "Call back 2 people", CalendarCheck, true], ["12 to 4", "Writing, no calls", PenLine, false], ["4:00", "Call back 3 people", CalendarCheck, true]] as const).map(([time, what, Icon, call], i) => (
        <In key={time} show={t > 400 + i * 800} className={cn("flex items-center gap-3 rounded-2xl p-4", call ? "bg-indigo-700 text-white" : "border bg-background")}><Icon className="size-5" /><span className="flex-1 text-sm font-semibold">{what}</span><span className="text-xs tabular-nums">{time}</span></In>
      ))}
    </div>
  );
}

// Title: the caller who wants to change the wire is stopped.
function WireStop({ t }: SceneProps) {
  const stop = t > 2400;
  return (
    <>
      <In show={t > 300} className="rounded-2xl border bg-background p-4 shadow"><p className="text-xs text-muted-foreground">Unknown caller</p><p className="mt-1 font-semibold">&ldquo;New bank account. Send the money there instead.&rdquo;</p></In>
      <div className="flex flex-1 items-center justify-center">
        <span className={cn("relative flex size-36 items-center justify-center rounded-full text-white transition-colors duration-500", stop ? "bg-red-600" : "bg-zinc-500")}>{stop ? <ShieldX className="size-16" /> : <Banknote className="size-16" />}</span>
      </div>
      <Panel show={t > 3000} icon={ShieldCheck} title="Likely scam stopped"><p className="text-[13px] text-muted-foreground">You got an alert. Check by calling a number you already trust.</p></Panel>
    </>
  );
}

// Title: everyone in the deal finds the same file.
function OneFile({ t }: SceneProps) {
  const people = [["Buyer", "left-0 top-0"], ["Seller", "right-0 top-0"], ["Agent", "left-0 bottom-0"], ["Lender", "right-0 bottom-0"]];
  return (
    <div className="relative h-80">
      <span className="absolute top-1/2 left-1/2 flex size-32 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-3xl bg-indigo-800 text-white shadow-xl"><FolderOpen className="size-10" /><span className="mt-1 text-sm font-semibold">File 5128</span></span>
      {people.map(([n, pos], i) => <In key={n} show={t > 400 + i * 700} className={cn("absolute", pos)}><span className="flex w-24 flex-col items-center gap-1 rounded-2xl border bg-background p-3 shadow"><User className="size-6" /><span className="text-sm font-medium">{n}</span></span></In>)}
    </div>
  );
}

export const PROPERTY_DEMOS: Record<string, DemoScene[]> = {
  "loan-officers": story(
    busy({ label: "On a file", tint: "#3730a3", color: "bg-indigo-600", kicker: "Rate lock day", title: "You're deep in a file", rows: [[FileText, "The Parks", "Docs due at 5:00"], [Clock, "Next call", "In 10 minutes"]], over: "New borrower", from: "(602) 555-0133", sub: "Buying their first home", fixSub: "Answered before they call another lender." }),
    talk({ label: "Borrower", title: "Buying or refinancing?", sub: "{agent} asks, you follow up", lines: [["Ravi Nair", "We found a house we love."], ["ai", "Congratulations! What's the price?"], ["Ravi Nair", "About $420,000. Jen Lowe sent us."]], form: "New loan", icon: Landmark, fields: [["Type", "Purchase"], ["Price", "About $420,000"], ["Sent by", "Jen Lowe"]] }),
    scene("Partners", "Partners never wait", "Everyone else is taken care of", FastLane),
    scene("Careful", "Some things stay off the phone", "You tell {agent} what not to take", KeepOut, { at: 3700, text: "Rates are yours to talk about" }),
    text({ name: "Ravi Nair", color: "bg-indigo-700", draft: "Hi Ravi! Here's the list of papers I need. Can we talk at 6?", reply: "Yes, 6 is perfect." }),
  ),
  "real-estate-brokerages": story(
    busy({ label: "Front desk", tint: "#134e4a", color: "bg-teal-600", kicker: "Summit Realty", title: "Every agent is out", rows: [[House, "Showings", "Five agents out"], [Handshake, "Closing", "Two agents busy"]], over: "Main line", from: "(480) 555-0176", sub: "Looking for an agent", fixSub: "The main line is always covered." }),
    scene("Right agent", "Find the right agent", "From your own directory", Office, { at: 3000, text: "Eli knows that area" }),
    ring({ label: "Connect", title: "Put through, with a whisper", sub: "The agent knows who it is", lines: [["Gail Ross", "I want to sell my home on Elm."], ["ai", "I'll get Eli for you."]], choices: [{ icon: User, title: "Eli", sub: "Listings, free now" }, { icon: UsersRound, title: "Sell team", sub: "If Eli can't answer" }], who: "Eli", text: "Gail Ross. Selling a home on Elm." }),
    scene("Brokers", "Brokers see it all", "Who called, and what happened", ({ t }) => (
      <div className="space-y-3">{([["Gail Ross", "Seller · Eli took it", Building2], ["Tom Yu", "Buyer · callback 3:30", CalendarCheck], ["Paint sales", "Screened out", ShieldX]] as const).map(([n, s, Icon], i) => <In key={n} show={t > 400 + i * 900} className="flex items-center gap-3 rounded-2xl border bg-background p-4 shadow"><span className="flex size-10 items-center justify-center rounded-full bg-teal-800 text-white"><Icon className="size-5" /></span><span className="leading-tight"><span className="block font-semibold">{n}</span><span className="text-xs text-muted-foreground">{s}</span></span></In>)}</div>
    ), { at: 3400, text: "3 calls. None missed." }),
  ),
  appraisers: story(
    busy({ label: "On site", tint: "#1e3a8a", color: "bg-blue-600", kicker: "Inspection", title: "Tape in one hand", rows: [[Camera, "44 Birch Lane", "Taking photos"]], over: "New order", from: "(623) 555-0150", sub: "Lender on the line", fixSub: "Keep measuring. The order is safe." }),
    scene("Measure", "You measure. {agent} answers.", "Both get done", Measure),
    talk({ label: "Order", title: "The whole order", sub: "No phone tag later", lines: [["ai", "What's the address and due date?"], ["Valley Bank", "8 Plum Court. Due the 14th."], ["ai", "Who can let us in?"]], form: "New order", icon: House, fields: [["Property", "8 Plum Court"], ["Due", "The 14th"], ["Access", "Owner, Mr. Lane"]] }),
    scene("Quiet time", "Your writing time is safe", "Callbacks wait for you", QuietDay),
    text({ name: "Mr. Lane", color: "bg-blue-700", draft: "Hi Mr. Lane, I'm the appraiser for 8 Plum Court. Is Monday at 10 okay?", reply: "Monday at 10 is fine." }),
  ),
  "title-escrow": story(
    busy({ label: "Closing day", tint: "#312e81", color: "bg-indigo-600", kicker: "Closing day", title: "Everyone calls at once", rows: [[FileSignature, "Room 1", "Signing now"], [FileSignature, "Room 2", "Signing now"]], over: "Caller 5 of 5", from: "(602) 555-0168", sub: "Asking about a closing", fixSub: "Your officers stay in the room." }),
    scene("One file", "Which file is it?", "{agent} finds out, every time", OneFile, { at: 3500, text: "Right file, right officer" }),
    scene("Scam check", "A risky call, stopped", "Wire talk is not taken by phone", WireStop),
    ring({ label: "Officer", title: "Real people get through", sub: "To the officer on their file", lines: [["Joan Pike", "I'm the buyer on file 5128."], ["ai", "Let me reach your officer."]], choices: [{ icon: FolderOpen, title: "Carla", sub: "Officer on 5128" }, { icon: User, title: "Dev", sub: "In a signing" }], who: "Carla", text: "Joan Pike, buyer on file 5128." }),
  ),
};
