import { Bath, CalendarCheck, Check, Clock, DoorOpen, Droplets, Flower2, Hammer, House, Lamp, Leaf, Moon, PaintRoller, PhoneForwarded, Ruler, Scissors, ShieldX, Sofa, Sprout, Star, Trees, User, Wrench, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DemoScene } from "./hero-demo";
import { Panel, type SceneProps } from "./phone-kit";
import { In } from "./scenes";
import { busy, ring, scene, story, talk, text } from "./story";

// The heroes of the home services pages (see landing-demo.tsx).

// Electricians: a breaker panel; the sparking circuit is the one that rings through.
function Breakers({ t }: SceneProps) {
  const names = ["Kitchen", "Garage", "Den", "Laundry", "Bedroom", "Patio", "Office", "Bath"];
  const bad = t > 1500;
  return (
    <div className="rounded-3xl bg-zinc-800 p-4 text-white shadow-xl">
      <p className="mb-3 flex items-center gap-2 text-xs text-white/70"><Zap className="size-4 text-amber-400" /> Main panel</p>
      <div className="grid grid-cols-2 gap-2.5">
        {names.map((n, i) => {
          const hot = bad && i === 3;
          return (
            <div key={n} className={cn("flex items-center justify-between rounded-lg px-3 py-3 text-xs transition-colors duration-500", hot ? "animate-pulse bg-red-600" : "bg-white/10")}>
              {n}<span className={cn("flex h-5 w-9 rounded-full p-0.5", hot ? "bg-black/40" : "bg-emerald-600")}><span className={cn("size-4 rounded-full bg-white transition-transform duration-500", hot ? "translate-x-0" : "translate-x-4")} /></span>
            </div>
          );
        })}
      </div>
      <In show={t > 2600} className="mt-3 rounded-lg bg-white px-3 py-2.5 text-[13px] font-medium text-zinc-900">Laundry: caller smells burning</In>
    </div>
  );
}

// Plumbers: water rises, then the valve closes and it drains.
function Water({ t }: SceneProps) {
  const off = t > 3000;
  const level = off ? Math.max(8, 70 - (t - 3000) / 25) : Math.min(70, t / 40);
  return (
    <div className="relative h-80 overflow-hidden rounded-3xl border bg-sky-500/10">
      <div className="absolute inset-x-0 bottom-0 bg-sky-500/70" style={{ height: `${level}%` }}><span className="absolute inset-x-0 top-0 h-1.5 bg-sky-300" /></div>
      <Bath className="absolute bottom-6 left-1/2 size-24 -translate-x-1/2 text-sky-950 dark:text-white" strokeWidth={1.25} />
      {!off && [20, 45, 70].map((x, i) => <Droplets key={x} className="absolute size-7 animate-bounce text-sky-700" style={{ left: `${x}%`, top: 30 + i * 14 }} />)}
      <In show={t > 800} className="absolute top-4 left-4 rounded-full bg-background px-3 py-1.5 text-xs font-medium shadow">{off ? "Water shut off" : "Is the main valve off?"}</In>
      <span className={cn("absolute top-4 right-4 flex size-14 items-center justify-center rounded-full text-white transition-all duration-700", off ? "rotate-90 bg-emerald-700" : "bg-red-600")}><Wrench className="size-7" /></span>
    </div>
  );
}

// Painters: rooms fill with color as the caller lists them.
function Rooms({ t }: SceneProps) {
  const rooms = [["Living room", "#0f766e", Sofa], ["Bedroom", "#7c3aed", Lamp], ["Hallway", "#c2410c", DoorOpen], ["Bath", "#1d4ed8", Bath]] as const;
  return (
    <div className="grid grid-cols-2 gap-3">
      {rooms.map(([n, color, Icon], i) => {
        const fill = Math.min(100, Math.max(0, (t - 500 - i * 800) / 8));
        return (
          <div key={n} className="relative h-36 overflow-hidden rounded-2xl border bg-muted">
            <span className="absolute inset-x-0 top-0" style={{ height: `${fill}%`, background: color }} />
            {fill > 0 && fill < 100 && <PaintRoller className="absolute right-3 size-6" style={{ top: `${Math.min(80, fill)}%` }} />}
            <span className={cn("absolute bottom-3 left-3 text-sm font-semibold transition-colors", fill > 85 && "text-white")}><Icon className="mb-1 size-5" />{n}</span>
          </div>
        );
      })}
    </div>
  );
}

// Landscaping: the mower cuts stripes while calls are sorted.
function Lawn({ t }: SceneProps) {
  const row = Math.min(5, Math.floor(t / 800));
  return (
    <>
      <div className="relative overflow-hidden rounded-3xl border">
        {Array.from({ length: 5 }, (_, i) => <div key={i} className={cn("h-9 transition-colors duration-500", i < row ? (i % 2 ? "bg-lime-500" : "bg-lime-600") : "bg-green-800")} />)}
        {row < 5 && <span className="absolute flex size-9 items-center justify-center rounded-full bg-orange-600 text-white" style={{ top: row * 36, left: `${((t % 800) / 800) * 85}%` }}><Scissors className="size-4" /></span>}
      </div>
      {([[Sprout, "New lawn, half an acre", "Callback at 4:30", 900], [Droplets, "Broken sprinkler", "Sent to your crew lead", 2000], [ShieldX, "Ad sales", "Screened out", 3100]] as const).map(([Icon, a, b, at]) => (
        <In key={a} show={t > at} className="flex items-center gap-3 rounded-2xl border bg-background p-3 shadow"><span className="flex size-9 items-center justify-center rounded-full bg-green-800 text-white"><Icon className="size-4" /></span><span className="leading-tight"><span className="block text-sm font-medium">{a}</span><span className="text-xs text-muted-foreground">{b}</span></span></In>
      ))}
    </>
  );
}

// Home improvement: a floor plan draws itself.
function Plan({ t }: SceneProps) {
  const draw = (at: number) => ({ strokeDasharray: 100, strokeDashoffset: Math.max(0, 100 - Math.max(0, t - at) / 8) });
  return (
    <Panel icon={Ruler} title="New kitchen">
      <svg viewBox="0 0 240 190" className="w-full" fill="none" stroke="currentColor" strokeWidth={4} aria-hidden>
        <rect x="10" y="10" width="220" height="170" rx="4" pathLength={100} style={draw(200)} />
        <path d="M14 46H150" pathLength={100} style={draw(1000)} /><path d="M46 46V120" pathLength={100} style={draw(1500)} />
        <rect x="95" y="95" width="80" height="38" rx="6" className="text-orange-600" pathLength={100} style={draw(2000)} />
        <circle cx="90" cy="28" r="9" pathLength={100} style={draw(2500)} /><circle cx="118" cy="28" r="9" pathLength={100} style={draw(2700)} />
      </svg>
      <div className="mt-3 grid grid-cols-2 gap-2 text-sm">{([["Size", "14 by 12 ft", 2600], ["Island", "Yes", 3000], ["Start", "March", 3400], ["Budget", "$45,000", 3800]] as const).map(([k, v, at]) => <In key={k} show={t > at} className="rounded-lg bg-muted px-3 py-2"><span className="block text-xs text-muted-foreground">{k}</span><span className="font-semibold">{v}</span></In>)}</div>
    </Panel>
  );
}

// Handyman: the to-do list ticks itself off.
function TodoList({ t }: SceneProps) {
  const jobs = [["Fix sticking door", DoorOpen], ["Hang 3 shelves", Hammer], ["Swap the faucet", Droplets], ["Mount a lamp", Lamp]] as const;
  return (
    <div className="rotate-[-1deg] rounded-sm bg-amber-200 p-5 pt-8 text-zinc-900 shadow-xl">
      <p className="mb-3 text-lg font-semibold">Mrs. Bell&apos;s list</p>
      {jobs.map(([j, Icon], i) => {
        const on = t > 600 + i * 800;
        return <div key={j} className={cn("flex items-center gap-3 border-b border-amber-900/20 py-3 transition-opacity duration-500", on ? "opacity-100" : "opacity-0")}><span className="flex size-6 items-center justify-center rounded border-2 border-zinc-800">{t > 1000 + i * 800 && <Check className="size-4" strokeWidth={3} />}</span><span className="flex-1 font-medium">{j}</span><Icon className="size-5" /></div>;
      })}
    </div>
  );
}

export const TRADES_DEMOS: Record<string, DemoScene[]> = {
  electricians: story(
    busy({ label: "On the job", tint: "#a16207", color: "bg-amber-600", kicker: "Panel upgrade", title: "Both hands are busy", rows: [[Zap, "200 amp panel", "Power back on at 3:00"]], over: "New customer", from: "(602) 555-0147", sub: "Needs an electrician", fixSub: "Finish the panel. The caller is covered." }),
    talk({ label: "Details", title: "What's the problem?", sub: "{agent} asks before you call back", lines: [["ai", "What's going on, and where are you?"], ["Dana Ruiz", "I want a car charger put in. 9 Cactus Way."], ["ai", "Got it. When is a good time to call?"]], form: "New job", icon: Zap, fields: [["Job", "Car charger"], ["Address", "9 Cactus Way"], ["Call back", "Today, 4:15"]] }),
    scene("Danger", "Emergencies stand out", "You choose what can't wait", Breakers, { at: 3600, text: "Urgent: calling you now" }),
    ring({ label: "Connected", title: "You're on it", sub: "A quick heads-up, then press 1", lines: [["Sam Lee", "I smell burning by the dryer!"], ["ai", "I'm getting the electrician now."]], who: "your cell", text: "Emergency. Sam Lee, burning smell." }),
    text({ name: "Dana Ruiz", color: "bg-amber-700", draft: "Hi Dana, I can look at your charger spot Thursday at 10. Does that work?", reply: "Thursday is great!" }),
  ),
  plumbers: story(
    busy({ label: "2 AM", tint: "#0c4a6e", color: "bg-sky-600", kicker: "Tuesday, 2:04 AM", title: "You're asleep", rows: [[Moon, "After hours", "Office opens at 7:00"]], over: "Calling for help", from: "(480) 555-0162", sub: "Water on the floor", fix: "{agent} is awake", fixSub: "Night calls get a real answer." }),
    scene("How bad?", "How bad is it?", "{agent} asks the right questions", Water, { at: 4200, text: "Valve is off. Still needs a visit." }),
    ring({ label: "On call", title: "Wake the right person", sub: "Only for a real emergency", lines: [["Pat Moore", "A pipe broke under the tub."], ["ai", "I'll reach the plumber on call."]], choices: [{ icon: Wrench, title: "Luis", sub: "On call tonight" }, { icon: Moon, title: "Ana", sub: "Off tonight" }], who: "Luis", text: "Pat Moore. Broken pipe, water is off." }),
    talk({ label: "Can wait", title: "The rest can wait", sub: "With a time to call back", lines: [["Jo Park", "My drain is slow. No rush."], ["ai", "Luis can call you at 8:30. Okay?"], ["Jo Park", "That works."]], form: "Callback", icon: CalendarCheck, fields: [["Name", "Jo Park"], ["Problem", "Slow drain"], ["Call back", "8:30 AM"]] }),
    text({ name: "Pat Moore", color: "bg-sky-700", draft: "Hi Pat, it's Luis. I'm 20 minutes away. Keep the valve closed.", reply: "Thank you so much!" }),
  ),
  painters: story(
    busy({ label: "Wet paint", tint: "#6d28d9", color: "bg-violet-600", kicker: "Halfway up the wall", title: "Wet paint won't wait", rows: [[PaintRoller, "Second coat", "Dries in 10 minutes"]], over: "Wants an estimate", from: "(623) 555-0119", sub: "Four rooms to paint", fixSub: "No lap marks. No lost estimate." }),
    scene("Rooms", "Every room, written down", "As the caller lists them", Rooms, { at: 4200, text: "4 rooms. Ready to quote." }),
    talk({ label: "Details", title: "Timing and colors", sub: "So your quote is right", lines: [["ai", "When would you like it done?"], ["Nora Hill", "Before my party on June 12."], ["ai", "And do you have colors picked?"]], form: "Estimate", icon: PaintRoller, fields: [["Name", "Nora Hill"], ["Done by", "June 12"], ["Colors", "Needs help"]] }),
    text({ name: "Nora Hill", color: "bg-violet-700", draft: "Hi Nora! Your quote is ready. I have color cards too. Can I stop by Tuesday?", reply: "Yes! Come at 5." }),
  ),
  landscaping: story(
    busy({ label: "Too loud", tint: "#166534", color: "bg-green-700", kicker: "Mower running", title: "You can't hear it ring", rows: [[Trees, "Oak Street job", "Crew of three"]], over: "New customer", from: "(480) 555-0171", sub: "Wants a new lawn", fix: "{agent} hears it", fixSub: "Keep mowing. The call is answered." }),
    scene("Sorted", "Mow on. Calls get sorted.", "Each one goes to the right place", Lawn),
    talk({ label: "Design", title: "Big jobs, captured", sub: "Every detail for your callback", lines: [["ai", "Tell me about your yard."], ["Amir Shah", "Half an acre. We want trees and a path."], ["ai", "Lovely. Is there a gate code?"]], form: "New design", icon: Flower2, fields: [["Yard", "Half an acre"], ["Wants", "Trees and a path"], ["Gate", "Code by text"]] }),
    ring({ label: "Crew lead", title: "Clients reach the crew", sub: "Not the owner's cell", lines: [["Beth Cho", "My sprinkler won't shut off."], ["ai", "I'll get your crew lead."]], choices: [{ icon: Leaf, title: "Marco", sub: "Beth's crew lead" }, { icon: User, title: "Owner", sub: "With a design client" }], who: "Marco", text: "Beth Cho. Sprinkler is stuck on." }),
    text({ name: "Amir Shah", color: "bg-green-800", draft: "Hi Amir! Rain today, so I'll walk the yard Friday at 9. Okay?", reply: "Friday works." }),
  ),
  "home-improvement": story(
    busy({ label: "On site", tint: "#9a3412", color: "bg-orange-600", kicker: "Site visit", title: "You're measuring", rows: [[Ruler, "Bath remodel", "Until 2:30"], [Hammer, "Tile crew", "Needs an answer"]], over: "New project", from: "(602) 555-0195", sub: "Wants a new kitchen", fixSub: "The big call didn't get away." }),
    scene("Project", "The project takes shape", "Size, style, timing and budget", Plan),
    ring({ label: "Customers", title: "Customers reach their lead", sub: "So you can sell the next job", lines: [["Ken Ito", "When does my tile come?"], ["ai", "Let me get your project lead."]], choices: [{ icon: House, title: "Rosa", sub: "Runs Ken's job" }, { icon: User, title: "Owner", sub: "On a site visit" }], who: "Rosa", text: "Ken Ito, asking about tile delivery." }),
    talk({ label: "Consult", title: "A time to talk", sub: "Before they call anyone else", lines: [["ai", "When can the owner call you?"], ["Lily Grant", "Tonight, after six."], ["ai", "You're set for 6:15."]], form: "Callback", icon: CalendarCheck, fields: [["Name", "Lily Grant"], ["About", "Kitchen"], ["Call at", "6:15 PM"]] }),
    text({ name: "Lily Grant", color: "bg-orange-700", draft: "Great talking, Lily. I'll come measure Saturday at 9. Any photos you love?", reply: "Sending them now!" }),
  ),
  handyman: story(
    busy({ label: "Just you", tint: "#1e40af", color: "bg-blue-600", kicker: "Company of one", title: "You're the whole crew", rows: [[Hammer, "Hanging a door", "Needs both hands"], [Clock, "Next job", "In 40 minutes"]], over: "New customer", from: "(480) 555-0158", sub: "Has a list of jobs", fix: "Meet your front desk", fixSub: "{agent} answers like a full office." }),
    scene("The list", "The whole list", "So one trip gets it done", TodoList, { at: 4300, text: "Bring: plane, drill, wrench" }),
    talk({ label: "Good fit?", title: "Is it a good fit?", sub: "{agent} knows what you take on", lines: [["Vic Dunn", "Can you add a room to my house?"], ["ai", "We do repairs and small jobs."], ["Vic Dunn", "Okay. I also need a gate fixed."]], form: "New job", icon: Hammer, fields: [["Room addition", "Not offered"], ["Gate repair", "Yes"], ["Area", "Yes, 3 miles"]] }),
    scene("Your day", "Back to a full day", "Callbacks at times you pick", ({ t }) => (
      <div className="space-y-3">
        {([["8:00", "Door repair", Hammer], ["11:00", "Mrs. Bell, 4 jobs", Star], ["2:30", "Gate repair", Wrench], ["4:30", "Call back 3 people", PhoneForwarded]] as const).map(([time, job, Icon], i) => (
          <In key={time} show={t > 400 + i * 700} className="flex items-center gap-4 rounded-2xl border bg-background p-4 shadow"><span className="w-12 text-sm font-semibold tabular-nums">{time}</span><span className="h-8 w-1 rounded bg-blue-600" /><span className="flex-1 text-sm font-medium">{job}</span><Icon className="size-4" /></In>
        ))}
      </div>
    )),
    text({ name: "Mrs. Bell", color: "bg-blue-700", draft: "Hi Mrs. Bell! I'll be there at 11 for all four jobs.", reply: "Wonderful, thank you!" }),
  ),
};
