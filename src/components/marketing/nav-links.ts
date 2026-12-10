import { AgentIcon } from "./agent-icon";
import type { IndustryGroup } from "@/lib/marketing/landing";
import {
  AudioLines, AudioWaveform, Briefcase, Building2, CalendarCheck, Car, CircleHelp, Code, FileAudio, Hammer, House, PhoneCall, Mic, Phone, Search, ShieldAlert, ShieldCheck, Tag, UserRoundPlus, Waypoints, type LucideIcon,
} from "lucide-react";

// The public site's product navigation, shared by the desktop mega menu and
// the phone menu: Redial, phone service, Live Agents and Echo, each with its own column,
// worded so the columns don't read as duplicates. Five links each with a
// one-line description, so the columns line up.

type Icon = LucideIcon | React.ComponentType<{ className?: string }>;
export type NavLink = { href: string; title: string; desc: string; icon: Icon };
export type NavProduct = { name: string; tagline: string; icon: Icon; links: NavLink[] };

export const NAV_PRODUCTS: NavProduct[] = [
  {
    name: "Redial", tagline: "AI call screening", icon: AudioLines,
    links: [
      { href: "/#redial", title: "What Redial does", desc: "Screening, live controls, Mirror", icon: ShieldCheck },
      { href: "/protect", title: "Fraud protection", desc: "Stops likely scams before they ring", icon: ShieldAlert },
      { href: "/redial/business", title: "Redial for business", desc: "Leads, transfers, a line for the team", icon: Briefcase },
      { href: "/pricing", title: "Redial pricing", desc: "Free, Personal, Business and Team", icon: Tag },
      { href: "/faq#topic-redial", title: "Redial questions", desc: "Screening, live calls, sharing a line", icon: CircleHelp },
    ],
  },
  {
    name: "Phone service", tagline: "Home and business lines", icon: Phone,
    links: [
      { href: "/home-phone", title: "Home phone", desc: "Replace your landline", icon: House },
      { href: "/business-phone", title: "Business phone", desc: "Desk phones, extensions, transfers", icon: Building2 },
      { href: "/phones", title: "Shop phones", desc: "Adapters, cordless and desk phones", icon: PhoneCall },
      { href: "/pricing#phone-service", title: "Phone plans", desc: "Home Phone and Business Phone", icon: Tag },
      { href: "/recording-studio", title: "Recording Studio", desc: "Greetings, phone menus, AI voices", icon: AudioWaveform },
    ],
  },
  {
    name: "Live Agents", tagline: "Real people on your phones", icon: AgentIcon,
    links: [
      { href: "/live-agents", title: "Search Live Agents", desc: "By skill, language and availability", icon: Search },
      { href: "/live-agents/how-it-works", title: "How it works", desc: "AI answers first, then a person", icon: Waypoints },
      { href: "/live-agents/how-it-works#pricing", title: "Live Agent rates", desc: "Per minute, per shift or monthly", icon: Tag },
      { href: "/become-a-live-agent", title: "Become an agent", desc: "Answer calls from home, your hours", icon: UserRoundPlus },
      { href: "/faq#topic-live-agents", title: "Questions & answers", desc: "Booking, payment, getting listed", icon: CircleHelp },
    ],
  },
  {
    name: "Echo", tagline: "Recordings and transcripts", icon: Mic,
    links: [
      { href: "/#features", title: "What Echo captures", desc: "Recordings, transcripts, summaries", icon: FileAudio },
      { href: "/#how-echo", title: "From meeting to report", desc: "Record, transcribe, share", icon: Waypoints },
      { href: "/pricing?product=echo", title: "Echo plans", desc: "Free to start, monthly or annual", icon: Tag },
      { href: "/developers", title: "Echo for developers", desc: "MCP, REST API and webhooks", icon: Code },
      { href: "/faq#topic-recording", title: "Echo questions", desc: "Recording, AI, workspaces", icon: CircleHelp },
    ],
  },
];

// The Industries menu. Each desktop column holds one group, or two short
// groups stacked with a divider; past NAV_INDUSTRY_LIMIT links a group shows
// "View more" (to its section on /industries) so the columns stay level.
// On phones the groups become one list.
export type NavIndustryGroup = { name: string; group: IndustryGroup; icon: Icon; links: { href: string; title: string }[] };
export const NAV_INDUSTRY_LIMIT = 5;

const HOME: NavIndustryGroup = {
  name: "Home services", group: "Home services", icon: Hammer,
  links: [
    { href: "/for/home-services", title: "All trades" }, { href: "/for/electricians", title: "Electricians" }, { href: "/for/plumbers", title: "Plumbers" }, { href: "/for/painters", title: "Painters" },
    { href: "/for/landscaping", title: "Landscaping" }, { href: "/for/home-improvement", title: "Home improvement" }, { href: "/for/handyman", title: "Handyman" },
  ],
};
const REAL_ESTATE: NavIndustryGroup = {
  name: "Real estate", group: "Real estate", icon: House,
  links: [
    { href: "/for/real-estate", title: "Real estate agents" }, { href: "/for/real-estate-brokerages", title: "Brokerages" }, { href: "/for/loan-officers", title: "Loan officers" },
    { href: "/for/appraisers", title: "Appraisers" }, { href: "/for/title-escrow", title: "Title and escrow" },
  ],
};
const AUTO: NavIndustryGroup = { name: "Automotive", group: "Automotive", icon: Car, links: [{ href: "/for/car-dealerships", title: "Car dealerships" }, { href: "/for/auto-service", title: "Service and parts" }] };
const PROFESSIONAL: NavIndustryGroup = { name: "Professional", group: "Professional services", icon: Briefcase, links: [{ href: "/for/insurance", title: "Insurance agencies" }, { href: "/for/law-firms", title: "Law firms" }] };
const VENUES: NavIndustryGroup = {
  name: "Venues", group: "Venues and bookings", icon: CalendarCheck,
  links: [
    { href: "/for/event-venues", title: "Event venues" }, { href: "/for/group-dining", title: "Group dining" }, { href: "/for/salons-spas", title: "Salons and spas" },
    { href: "/for/fitness-studios", title: "Fitness studios" }, { href: "/for/tours-activities", title: "Tours and activities" },
  ],
};

export const NAV_INDUSTRY_COLUMNS: NavIndustryGroup[][] = [[HOME], [REAL_ESTATE], [AUTO, PROFESSIONAL], [VENUES]];
export const NAV_INDUSTRIES: NavIndustryGroup[] = NAV_INDUSTRY_COLUMNS.flat();

export const NAV_MORE = [
  { href: "/live-agents", label: "Live Agents" },
  { href: "/pricing", label: "Pricing" },
  { href: "/developers", label: "Developers" },
  { href: "/contact", label: "Contact" },
];
