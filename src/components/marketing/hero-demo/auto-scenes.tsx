import { BadgeDollarSign, CalendarCheck, Car, CarFront, Cog, Gauge, Headset, KeyRound, Package, Truck, User, UsersRound, Wrench } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DemoScene } from "./hero-demo";
import { Checks, Panel, type SceneProps } from "./phone-kit";
import { In } from "./scenes";
import { busy, ring, scene, story, talk, text } from "./story";

// The heroes of the automotive pages (see landing-demo.tsx).

// Dealerships: the caller's pick on the lot lights up.
function Lot({ t }: SceneProps) {
  const colors = ["text-slate-500", "text-red-600", "text-sky-600", "text-slate-500", "text-emerald-600", "text-amber-600", "text-slate-500", "text-violet-600", "text-sky-600"];
  const on = t > 1800;
  return (
    <>
      <div className="grid grid-cols-3 gap-2 rounded-3xl bg-zinc-800 p-3">
        {colors.map((c, i) => <span key={i} className={cn("flex h-20 items-center justify-center rounded-xl border-x border-white/30 transition-all duration-700", on && i === 4 ? "scale-110 bg-white shadow-xl" : on && "opacity-35")}><Car className={cn("size-10", c)} /></span>)}
      </div>
      <Panel show={t > 2500}><p className="font-semibold">Green SUV, stock 204</p><p className="text-sm text-muted-foreground">Salesperson will confirm it&apos;s here</p></Panel>
    </>
  );
}

// Dealerships: one line splits into four departments.
function Departments({ t }: SceneProps) {
  const picked = t > 3000;
  return (
    <>
      <div className="mx-auto flex w-fit items-center gap-2 rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background"><Headset className="size-4" /> How can we help?</div>
      <span className="mx-auto h-6 w-0.5 bg-border" />
      <div className="grid grid-cols-2 gap-3">
        {([["Sales", Car], ["Service", Wrench], ["Parts", Cog], ["Finance", BadgeDollarSign]] as const).map(([n, Icon], i) => (
          <In key={n} show={t > 500 + i * 450}><div className={cn("flex flex-col items-center gap-2 rounded-2xl border-2 bg-background p-5 transition-all duration-500", picked && (n === "Service" ? "border-emerald-600 shadow-lg" : "opacity-45"))}><Icon className="size-7" /><span className="text-sm font-semibold">{n}</span></div></In>
        ))}
      </div>
    </>
  );
}

// Service: the dash lights tell the story.
function Dash({ t }: SceneProps) {
  const turn = Math.min(120, t / 18) - 60;
  return (
    <div className="rounded-3xl bg-zinc-900 p-5 text-white shadow-xl">
      <div className="relative mx-auto h-28 w-52 overflow-hidden"><div className="size-52 rounded-full border-[10px] border-white/20" /><span className="absolute bottom-0 left-1/2 h-20 w-1 origin-bottom rounded bg-red-500" style={{ transform: `translateX(-50%) rotate(${turn}deg)` }} /></div>
      <p className="mt-2 text-center text-2xl font-semibold tabular-nums">{Math.min(48210, Math.floor(t * 16)).toLocaleString("en-US")} mi</p>
      <div className="mt-4 grid grid-cols-3 gap-2 text-center text-[11px]">
        {([["Engine", Cog, 1200], ["Tires", Gauge, 2000], ["Service", Wrench, 2800]] as const).map(([n, Icon, at]) => <span key={n} className={cn("flex flex-col items-center gap-1 rounded-xl py-3 transition-colors duration-500", t > at ? "bg-amber-500 text-zinc-950" : "bg-white/10 text-white/70")}><Icon className="size-5" />{n}</span>)}
      </div>
    </div>
  );
}

// Parts: the shelf finds the right box.
function Shelf({ t }: SceneProps) {
  const found = t > 2400;
  return (
    <>
      <div className="space-y-3 rounded-3xl border bg-muted/50 p-4">
        {[0, 1, 2].map((r) => (
          <div key={r} className="flex justify-around border-b-4 border-zinc-500 pb-1">
            {[0, 1, 2, 3].map((c) => <Package key={c} className={cn("size-11 transition-all duration-700", found && (r === 1 && c === 2 ? "-translate-y-1 scale-125 text-emerald-700" : "opacity-30"))} strokeWidth={1.5} />)}
          </div>
        ))}
      </div>
      <Panel show={t > 1000} icon={Cog} title="Parts request"><Checks t={t} at={1300} step={700} items={["2019 pickup, 5.3 liter", "Water pump", "Pickup today after 3"]} /></Panel>
    </>
  );
}

export const AUTO_DEMOS: Record<string, DemoScene[]> = {
  "car-dealerships": story(
    busy({ label: "Saturday", tint: "#7f1d1d", color: "bg-red-600", kicker: "Saturday, 11:20", title: "The floor is full", rows: [[UsersRound, "Sales team", "All with customers"], [KeyRound, "Test drives", "Three out now"]], over: "Ready to buy", from: "(602) 555-0184", sub: "Calling other stores too", fixSub: "The next store never gets that call." }),
    scene("Which one?", "Which one do they want?", "{agent} knows what you tell it", Lot),
    talk({ label: "Trade-in", title: "Trade-in and timing", sub: "Before you pick up the phone", lines: [["ai", "Do you have a car to trade in?"], ["Chris Doan", "Yes, a 2017 sedan. 80,000 miles."], ["ai", "When would you like to come by?"]], form: "Buyer", icon: CarFront, fields: [["Name", "Chris Doan"], ["Trade", "2017 sedan"], ["Visit", "Today, 2:00"]] }),
    ring({ label: "Sales", title: "Straight to the floor", sub: "With a heads-up first", lines: [["ai", "I'll get someone who can help you."]], choices: [{ icon: User, title: "Tasha", sub: "Just finished a sale" }, { icon: User, title: "Ben", sub: "On a test drive" }], who: "Tasha", text: "Chris Doan. Green SUV, has a trade." }),
    scene("Departments", "No more phone tag", "One line, four departments", Departments, { at: 3500, text: "Sent to service" }),
  ),
  "auto-service": story(
    busy({ label: "8 AM rush", tint: "#334155", color: "bg-slate-600", kicker: "Service desk, 8:02", title: "The counter is six deep", rows: [[UsersRound, "Drop-offs", "Six waiting"], [Wrench, "Advisors", "All helping people"]], over: "On the phone", from: "(480) 555-0129", sub: "Needs service", fixSub: "Nobody waits on hold." }),
    talk({ label: "Vehicle", title: "What's it doing?", sub: "{agent} gets the basics", lines: [["ai", "What are you driving?"], ["Mia Fox", "A 2020 hatchback. It shakes at 60."], ["ai", "How many miles are on it?"]], form: "Service request", icon: Car, fields: [["Car", "2020 hatchback"], ["Problem", "Shakes at 60"], ["Day", "Wednesday"]] }),
    scene("Dashboard", "Ready for your advisor", "Miles, lights and the problem", Dash, { at: 3600, text: "Callback set for 9:15" }),
    scene("Parts", "Parts calls go to parts", "First time, every time", Shelf),
    ring({ label: "Stranded", title: "Stranded? A person, now.", sub: "Urgent callers skip the line", lines: [["Otis Ray", "I'm stuck on the 101."], ["ai", "I'm getting an advisor now."]], choices: [{ icon: Truck, title: "Kelly", sub: "Handles tow-ins" }, { icon: CalendarCheck, title: "Callback", sub: "For everyone else" }], who: "Kelly", text: "Otis Ray, stuck on the 101." }),
    text({ name: "Mia Fox", color: "bg-slate-700", draft: "Hi Mia, it's two worn tires. $310 for both. Okay to go ahead?", reply: "Yes, please!" }),
  ),
};
