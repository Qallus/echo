import { Bike, CalendarDays, CalendarPlus, Dumbbell, GlassWater, Map as MapIcon, Mountain, PartyPopper, Scissors, Sparkles, User, UsersRound, UtensilsCrossed, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DemoScene } from "./hero-demo";
import { Panel, type SceneProps } from "./phone-kit";
import { busy, ring, scene, story, talk, text } from "./story";

// The heroes of the venues and bookings pages (see landing-demo.tsx). The
// calendar picture shows what Redial really does: a date said on a recorded
// call lands on the calendar (synced to Google) for the business to confirm.

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// A week on the calendar; the asked-for day fills in and waits to be confirmed.
function penciled(o: { day: number; date: string; title: string; sub: string; icon: LucideIcon }) {
  return function Week({ t }: SceneProps) {
    const on = t > 1500;
    return (
      <>
        <div className="grid grid-cols-7 gap-1.5 rounded-3xl border bg-background p-3">
          {DAYS.map((d, i) => (
            <div key={d} className={cn("flex flex-col items-center gap-1 rounded-xl py-2 transition-all duration-700", on && i === o.day ? "scale-110 bg-amber-100 shadow-lg dark:bg-amber-500/20" : on && "opacity-40")}>
              <span className="text-[10px] font-medium text-muted-foreground">{d}</span>
              <span className="text-sm font-semibold">{12 + i}</span>
            </div>
          ))}
        </div>
        <Panel show={t > 2200} icon={o.icon} title={o.date}>
          <p className="font-semibold">{o.title}</p>
          <p className="text-sm text-muted-foreground">{o.sub}</p>
          <p className={cn("mt-2 flex items-center gap-1.5 text-xs font-medium text-amber-700 transition-opacity duration-500 dark:text-amber-300", t > 3000 ? "opacity-100" : "opacity-0")}><CalendarPlus className="size-3.5" /> To confirm</p>
        </Panel>
      </>
    );
  };
}

const synced = { at: 3800, text: "Synced to Google Calendar" };

export const VENUE_DEMOS: Record<string, DemoScene[]> = {
  "event-venues": story(
    busy({ label: "9:40 PM", tint: "#4c1d95", color: "bg-violet-600", kicker: "Tuesday, 9:40 PM", title: "The office closed hours ago", rows: [[PartyPopper, "This weekend", "Two weddings to run"], [UsersRound, "Events team", "Off until morning"]], over: "Asking about a date", from: "(480) 555-0172", sub: "Planning a wedding", fixSub: "Every date question gets an answer." }),
    talk({ label: "The date", title: "Is Saturday the 17th open?", sub: "{agent} gets the details", lines: [["Ana Ruiz", "Is Saturday the 17th open for a wedding?"], ["ai", "I'll check with the team. How many guests?"], ["Ana Ruiz", "About 120, with dinner."]], form: "Event request", icon: PartyPopper, fields: [["Date", "Sat, May 17"], ["Guests", "120, dinner"], ["Budget", "Around $15k"]] }),
    scene("Calendar", "On your calendar", "Ready to confirm in the morning", penciled({ day: 5, date: "Saturday, May 17", title: "Ana Ruiz · wedding", sub: "120 guests, dinner", icon: PartyPopper }), synced),
    text({ name: "Ana Ruiz", color: "bg-violet-700", draft: "Hi Ana, the 17th is open! Want to tour Thursday at 4?", reply: "Yes! See you then." }),
  ),
  "group-dining": story(
    busy({ label: "7 PM rush", tint: "#7c2d12", color: "bg-orange-600", kicker: "Friday, 7:05 PM", title: "Every table is full", rows: [[UtensilsCrossed, "Kitchen", "40 tickets up"], [UsersRound, "Hosts", "Seating a line"]], over: "Party booking", from: "(602) 555-0148", sub: "Rehearsal dinner", fixSub: "The big party still gets an answer." }),
    talk({ label: "The party", title: "A table for 24?", sub: "{agent} gets the details", lines: [["Sam Lee", "Can you do 24 people for a rehearsal dinner?"], ["ai", "Happy to help. Which night, and what time?"], ["Sam Lee", "Friday the 16th, around 6."]], form: "Group request", icon: GlassWater, fields: [["Date", "Fri, May 16, 6:00"], ["Party", "24 people"], ["Room", "Private room"]] }),
    scene("Calendar", "On your calendar", "For the manager to confirm", penciled({ day: 4, date: "Friday, May 16", title: "Sam Lee · party of 24", sub: "Rehearsal dinner, private room", icon: UtensilsCrossed }), synced),
    text({ name: "Sam Lee", color: "bg-orange-700", draft: "Hi Sam, the private room is yours on the 16th at 6. Here's the group menu.", reply: "Perfect, thank you!" }),
  ),
  "salons-spas": story(
    busy({ label: "Mid-color", tint: "#831843", color: "bg-pink-600", kicker: "Saturday, 11:15", title: "Every chair is full", rows: [[Scissors, "Stylists", "All with clients"], [Sparkles, "Spa rooms", "Booked till 3"]], over: "New client", from: "(480) 555-0133", sub: "Wants a color appointment", fixSub: "No more new clients lost to voicemail." }),
    talk({ label: "The service", title: "Balayage this week?", sub: "{agent} gets the details", lines: [["Jo Park", "Do you have time for balayage this week?"], ["ai", "Let me get the details. Which days work?"], ["Jo Park", "Thursday afternoon is best."]], form: "Appointment request", icon: Scissors, fields: [["Service", "Balayage"], ["Day", "Thursday, after 1"], ["New client", "Yes"]] }),
    scene("Calendar", "On your calendar", "Confirm between clients", penciled({ day: 3, date: "Thursday, May 15", title: "Jo Park · balayage", sub: "New client, afternoon", icon: Scissors }), synced),
    text({ name: "Jo Park", color: "bg-pink-700", draft: "Hi Jo, Thursday at 2 with Mia works. See you then!", reply: "Booked, thank you!" }),
  ),
  "fitness-studios": story(
    busy({ label: "In class", tint: "#14532d", color: "bg-green-600", kicker: "Monday, 6:10 PM", title: "Class is full and loud", rows: [[Dumbbell, "Instructor", "Teaching"], [UsersRound, "Front desk", "Checking people in"]], over: "First-timer", from: "(623) 555-0190", sub: "Wants to try a class", fixSub: "New members get an answer right away." }),
    talk({ label: "First class", title: "Can I try a class?", sub: "{agent} gets the details", lines: [["Dev Patel", "I've never done pilates. Can I try a class?"], ["ai", "Of course. Which days work for you?"], ["Dev Patel", "Wednesday evening."]], form: "Trial request", icon: Dumbbell, fields: [["Class", "Intro pilates"], ["Day", "Wed, 6:00 PM"], ["Experience", "First time"]] }),
    scene("Calendar", "On your calendar", "Confirm after class", penciled({ day: 2, date: "Wednesday, May 14", title: "Dev Patel · trial class", sub: "Intro pilates, first time", icon: Dumbbell }), synced),
    ring({ label: "Members", title: "Members ring through", sub: "When you choose", lines: [["Kim Wu", "I left my keys in locker 12."], ["ai", "I'll get the front desk now."]], choices: [{ icon: User, title: "Front desk", sub: "Checking people in" }, { icon: Dumbbell, title: "Instructor", sub: "Teaching" }], who: "Front desk", text: "Kim Wu, keys in locker 12." }),
  ),
  "tours-activities": story(
    busy({ label: "On the trail", tint: "#164e63", color: "bg-cyan-600", kicker: "Saturday, 10:30", title: "Out with a group", rows: [[Mountain, "Guide", "Two hours from the van"], [Bike, "Rentals", "All out"]], over: "Group booking", from: "(928) 555-0116", sub: "School trip, 30 students", fixSub: "The next group still gets an answer." }),
    talk({ label: "The group", title: "A tour for 30?", sub: "{agent} gets the details", lines: [["Ms. Grant", "Can you take 30 students on the canyon tour?"], ["ai", "Let me get the details. Which day?"], ["Ms. Grant", "Friday the 16th, in the morning."]], form: "Group request", icon: MapIcon, fields: [["Tour", "Canyon walk"], ["Date", "Fri, May 16, AM"], ["Group", "30 students, 4 adults"]] }),
    scene("Calendar", "On your calendar", "Confirm when you're back", penciled({ day: 4, date: "Friday, May 16", title: "School trip · 34 people", sub: "Canyon walk, morning", icon: CalendarDays }), synced),
    text({ name: "Ms. Grant", color: "bg-cyan-700", draft: "Hi! The 16th at 9 works for 34. Here's the meeting spot and what to bring.", reply: "Wonderful, thank you!" }),
  ),
};
