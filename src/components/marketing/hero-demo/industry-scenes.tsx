import {
  BedDouble, Briefcase, CalendarCheck, Droplets, Flame, Hammer, House, Landmark, Lock, MapPin, PhoneIncoming, Scale, ShieldX, User, Wrench,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { DemoScene } from "./hero-demo";
import { INSURANCE_SCENES } from "./insurance-scenes";
import { Chat, Checks, Choices, clickAt, DarkCall, DarkRow, Fields, Note, Opening, Panel, Player, Screen, Thread, Whisper, type SceneProps } from "./phone-kit";
import { slowed } from "./redial-scenes";
import { In } from "./scenes";

// The heroes of /for/*: one story per page (see landing-demo.tsx). Insurance
// has its own file.

/* ---------------------------------------------------------- home services */

function OnTheJob({ t }: SceneProps) {
  return (
    <Opening t={t} tint="#9a3412" kicker="On the job" title="Your hands are full" fix="{agent} has the phone" fixSub="Stay on the ladder. The job isn't lost.">
      <DarkRow show={t > 300} icon={Hammer} title="Water heater install" sub="Two hours to go" />
      <DarkCall show={t > 1200} icon={PhoneIncoming} color="bg-orange-600" over="New customer" title="(623) 555-0183" sub="Needs a plumber" />
    </Opening>
  );
}
function JobDetails({ t }: SceneProps) {
  return (
    <Screen title="Job details, captured" sub="{agent} is talking with a new customer">
      <Chat t={t} lines={[
        { at: 300, who: "ai", text: "What's going on, and where are you?" },
        { at: 1500, who: "caller", name: "Gary Mills", text: "Kitchen sink is backing up. 41 Palm Lane." },
        { at: 3000, who: "ai", text: "Is any water on the floor?" },
        { at: 4000, who: "caller", name: "Gary Mills", text: "No, just slow." },
      ]} />
      <Fields t={t} title="New job" icon={Wrench} className="mt-auto" fields={[{ label: "Problem", value: "Slow kitchen drain", at: 1900 }, { label: "Address", value: "41 Palm Lane", at: 2600 }, { label: "Urgent", value: "No", at: 4400 }]} />
    </Screen>
  );
}
function ServiceArea({ t }: SceneProps) {
  const inside = t > 2000;
  return (
    <Screen title="In your service area" sub="{agent} knows where you work">
      <div className="relative h-72 overflow-hidden rounded-3xl border bg-emerald-500/10">
        {[18, 42, 66, 88].map((p) => <span key={p} className="absolute inset-x-0 h-1.5 bg-background" style={{ top: `${p}%` }} />)}
        {[14, 38, 60, 84].map((p) => <span key={p} className="absolute inset-y-0 w-1.5 bg-background" style={{ left: `${p}%` }} />)}
        <span className={cn("absolute top-1/2 left-1/2 size-56 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-emerald-700 bg-emerald-600/20 transition-transform duration-1000", t > 600 ? "scale-100" : "scale-0")} />
        <span className="absolute top-1/2 left-1/2 flex size-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-foreground text-background"><Wrench className="size-5" /></span>
        <MapPin className={cn("absolute top-[30%] left-[62%] size-9 fill-orange-600 text-white transition-all duration-500", inside ? "translate-y-0 opacity-100" : "-translate-y-8 opacity-0")} />
      </div>
      <Panel show={t > 2500}><p className="font-semibold">41 Palm Lane</p><p className="text-sm text-muted-foreground">4 miles away · inside your area</p></Panel>
      <Note show={t > 3500} className="mt-auto">Yes, you can help this customer</Note>
    </Screen>
  );
}
function Emergency({ t }: SceneProps) {
  return (
    <Screen title="Emergencies ring through" sub="You decide what's urgent">
      <Chat t={t} lines={[{ at: 300, who: "caller", name: "Tina Cole", text: "A pipe burst! Water is everywhere!" }, { at: 1500, who: "ai", text: "I'm getting the owner right now." }]} />
      <div className="flex flex-1 items-center justify-center"><span className="relative flex size-28 items-center justify-center rounded-full bg-red-600 text-white"><span className="absolute inset-0 animate-ping rounded-full bg-red-600/35" /><Droplets className="relative size-12" /></span></div>
      <Whisper show={t > 2500} done={t > 4500} who="your cell" text="Emergency. Tina Cole, burst pipe." />
    </Screen>
  );
}
function JobText({ t }: SceneProps) {
  return <Thread t={t} name="Gary Mills" sub="From your business number" color="bg-orange-700" draft="Hi Gary, I can be there tomorrow between 9 and 11 for the drain." sentAt={2700} after={[{ at: 4000, text: "Perfect, see you then." }]} />;
}

/* ------------------------------------------------------------ real estate */

function AtShowing({ t }: SceneProps) {
  return (
    <Opening t={t} tint="#115e59" kicker="Open house" title="You're with a buyer" fix="{agent} answered" fixSub="The next buyer doesn't have to wait.">
      <DarkRow show={t > 300} icon={House} title="28 Ridge Road" sub="Showing until 3:30" />
      <DarkCall show={t > 1200} icon={PhoneIncoming} color="bg-teal-600" over="Calling from the yard sign" title="(480) 555-0136" sub="Parked outside a listing" />
    </Opening>
  );
}
function WhichHome({ t }: SceneProps) {
  return (
    <Screen title="Which home?" sub="{agent} knows your listings">
      <Chat t={t} lines={[{ at: 300, who: "caller", name: "Leah Kim", text: "I'm outside the house on Maple. Is it still for sale?" }, { at: 3000, who: "ai", text: "It is! Four bedrooms, listed at $489,000." }]} />
      <Panel show={t > 1600} className="mt-auto overflow-hidden p-0">
        <div className="relative flex h-44 items-end justify-center bg-gradient-to-b from-sky-400 to-sky-100 dark:from-sky-800 dark:to-sky-950"><House className="size-32 fill-white text-teal-800" strokeWidth={1.25} /><span className="absolute inset-x-0 bottom-0 h-5 bg-emerald-600" /><span className="absolute top-3 left-3 rounded-full bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white">For sale</span></div>
        <div className="p-4"><p className="text-xl font-semibold">$489,000</p><p className="text-sm text-muted-foreground">117 Maple Street</p><p className="mt-2 flex items-center gap-1.5 text-sm"><BedDouble className="size-4" /> 4 bed · 3 bath</p></div>
      </Panel>
    </Screen>
  );
}
function BuyerNeeds({ t }: SceneProps) {
  return (
    <Screen title="Ready-to-buy details" sub="So your callback starts strong">
      <Chat t={t} lines={[{ at: 300, who: "ai", text: "Are you working with a lender, and when would you like to move?" }, { at: 1800, who: "caller", name: "Leah Kim", text: "Yes, we're pre-approved. We want to move by June." }]} />
      <Fields t={t} title="Buyer" icon={User} className="mt-auto" fields={[{ label: "Name", value: "Leah Kim", at: 600 }, { label: "Home", value: "117 Maple", at: 1200 }, { label: "Loan", value: "Pre-approved", at: 2600 }, { label: "Budget", value: "Up to $500,000", at: 3400 }, { label: "Move by", value: "June", at: 4200 }]} />
      <Note show={t > 5200} tone="bad" icon={Flame}>Hot lead</Note>
    </Screen>
  );
}
function HotLead({ t }: SceneProps) {
  return (
    <Screen title="Hot leads ring you" sub="Everyone else gets a callback">
      <Choices picked={t > 1200 ? "Leah Kim" : undefined} items={[{ icon: Flame, title: "Leah Kim", sub: "Pre-approved, wants Maple Street" }, { icon: CalendarCheck, title: "Rob Vance", sub: "Just looking · callback at 5:00" }, { icon: ShieldX, title: "Ad sales", sub: "Screened out" }]} />
      <div className="mt-auto" />
      <Whisper show={t > 2200} done={t > 4200} who="your cell" text="Leah Kim, pre-approved, about 117 Maple." />
    </Screen>
  );
}
function ListingText({ t }: SceneProps) {
  return <Thread t={t} name="Leah Kim" sub="From your business number" color="bg-teal-700" draft="Great talking, Leah! Here's 117 Maple: photos and floor plan. Is Saturday good for a tour?" sentAt={3000} after={[{ at: 4200, text: "Saturday at 10 is perfect!" }]} />;
}

/* -------------------------------------------------------------- law firms */

function InCourt({ t }: SceneProps) {
  return (
    <Opening t={t} tint="#1e3a8a" kicker="Hale & Ortiz Law" title="Every attorney is busy" fix="{agent} answers for the firm" fixSub="A new client never reaches voicemail.">
      <DarkRow show={t > 300} icon={Landmark} title="Ms. Hale" sub="Hearing until noon" />
      <DarkRow show={t > 800} icon={Briefcase} title="Mr. Ortiz" sub="With a client" />
      <DarkCall show={t > 1600} icon={PhoneIncoming} color="bg-blue-700" over="Possible new client" title="(602) 555-0109" sub="Found you in a search" />
    </Opening>
  );
}
function Intake({ t }: SceneProps) {
  return (
    <Screen title="The basics, gathered" sub="No billable time spent">
      <Chat t={t} lines={[{ at: 300, who: "ai", text: "What kind of matter is this about?" }, { at: 1500, who: "caller", name: "Erin Blake", text: "A lease problem with my shop's landlord." }, { at: 3200, who: "ai", text: "Thank you. An attorney will follow up with you." }]} />
      <Fields t={t} title="New matter" icon={Scale} className="mt-auto" fields={[{ label: "Name", value: "Erin Blake", at: 900 }, { label: "Matter", value: "Commercial lease", at: 2300 }, { label: "Found us", value: "Online search", at: 3800 }, { label: "Call back", value: "Today after 1 PM", at: 4600 }]} />
    </Screen>
  );
}
function Solicitors({ t }: SceneProps) {
  const C = [["Erin Blake", "New client", true, 400], ["Ad agency", "Sales pitch", false, 1300], ["Robocall", "Recorded message", false, 2200], ["James Wu", "Current client", true, 3100]] as const;
  return (
    <Screen title="Clients in, sales calls out" sub="Only real matters reach your staff">
      {C.map(([n, s, ok, at]) => (
        <In key={n} show={t > at}><div className={cn("flex items-center gap-3 rounded-2xl border-2 bg-background p-4 transition-all duration-700", t > at + 700 && (ok ? "border-emerald-600" : "translate-x-2 border-red-600 opacity-55"))}>
          <span className={cn("flex size-10 items-center justify-center rounded-full", ok ? "bg-emerald-700 text-white" : "bg-red-600 text-white")}>{ok ? <User className="size-5" /> : <ShieldX className="size-5" />}</span>
          <span className="flex-1 leading-tight"><span className="block font-semibold">{n}</span><span className="text-xs text-muted-foreground">{s}</span></span><span className="text-xs font-medium">{ok ? "Helped" : "Screened"}</span>
        </div></In>
      ))}
    </Screen>
  );
}
function RightAttorney({ t }: SceneProps) {
  return (
    <Screen title="Urgent? Right to the attorney" sub="With a heads-up first">
      <Chat t={t} lines={[{ at: 300, who: "caller", name: "James Wu", text: "I was just served papers. I need Ms. Hale." }, { at: 1600, who: "ai", text: "Let me try her now, James." }]} />
      <Choices picked={t > 2400 ? "Ms. Hale" : undefined} items={[{ icon: Scale, title: "Ms. Hale", sub: "James's attorney" }, { icon: Briefcase, title: "Mr. Ortiz", sub: "With a client" }]} />
      <div className="mt-auto" />
      <Whisper show={t > 3000} done={t > 4900} who="Ms. Hale" text="James Wu, current client. He was served today." />
    </Screen>
  );
}
function PrivateFile({ t }: SceneProps) {
  return (
    <Screen title="Ready for the file" sub="Seen only by people you choose">
      <Panel icon={Scale} title="James Wu"><p className="text-[13px] text-muted-foreground">Client was served today. Ms. Hale took the call.</p><div className="mt-3"><Checks t={t} at={700} items={["Copy of the papers requested", "Meeting tomorrow at 9:00"]} /></div></Panel>
      <In show={t > 1900}><Player t={t} from={2200} /></In>
      <Panel show={t > 2900} icon={Lock} title="Who can see this" className="mt-auto">
        {[["Ms. Hale", true], ["Paralegal", true], ["Front desk", false]].map(([n, ok]) => <p key={String(n)} className="flex items-center justify-between py-1.5 text-sm"><span>{n}</span>{ok ? <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">Can see</span> : <span className="flex items-center gap-1 text-xs text-muted-foreground"><Lock className="size-3.5" /> No access</span>}</p>)}
      </Panel>
    </Screen>
  );
}

const set = (s: DemoScene[]) => s.map(slowed);
export const INDUSTRY_DEMOS: Record<string, DemoScene[]> = {
  insurance: INSURANCE_SCENES,
  "home-services": set([
    { label: "On the job", ms: 5000, Scene: OnTheJob, screen: "dark" }, { label: "Job details", ms: 6000, Scene: JobDetails, screen: "light" },
    { label: "Service area", ms: 5000, Scene: ServiceArea, screen: "light" }, { label: "Emergency", ms: 6000, Scene: Emergency, screen: "light", cursor: clickAt("press1", 4500) },
    { label: "Text", ms: 5600, Scene: JobText, screen: "light", cursor: clickAt("send-text", 2700) },
  ]),
  "real-estate": set([
    { label: "Showing", ms: 5000, Scene: AtShowing, screen: "dark" }, { label: "Which home", ms: 5400, Scene: WhichHome, screen: "light" },
    { label: "Buyer", ms: 6400, Scene: BuyerNeeds, screen: "light" }, { label: "Hot lead", ms: 5600, Scene: HotLead, screen: "light", cursor: clickAt("press1", 4200) },
    { label: "Text", ms: 5800, Scene: ListingText, screen: "light", cursor: clickAt("send-text", 3000) },
  ]),
  "law-firms": set([
    { label: "All busy", ms: 5200, Scene: InCourt, screen: "dark" }, { label: "Intake", ms: 6400, Scene: Intake, screen: "light" },
    { label: "Screened", ms: 5200, Scene: Solicitors, screen: "light" }, { label: "Attorney", ms: 6400, Scene: RightAttorney, screen: "light", cursor: clickAt("press1", 4900) },
    { label: "File", ms: 5400, Scene: PrivateFile, screen: "light" },
  ]),
};
