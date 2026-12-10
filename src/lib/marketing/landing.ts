// Content for the feature, industry, comparison and ad landing pages
// (/features/*, /for/*, /vs/*, /lp/*), rendered by
// components/marketing/landing-page.tsx. "{agent}" becomes the rotating
// assistant name. Keep claims to what Redial does (Launch 11: legal
// review of comparison and ad claims).
import { COMPARISONS } from "./comparisons";
import { INDUSTRIES, SETUP_STEPS } from "./industries";

export type LandingIcon =
  | "bot" | "shield" | "phone-forward" | "phone-missed" | "clock" | "file" | "calendar" | "users" | "message" | "workflow" | "mic" | "search"
  | "lock" | "ban" | "key" | "bell" | "home" | "hammer" | "scale" | "building" | "briefcase" | "headset" | "sparkles" | "dollar" | "check";

export type Point = { icon: LandingIcon; title: string; desc: string };
export type Faq = { q: string; a: string };

export const INDUSTRY_GROUPS = ["Home services", "Automotive", "Real estate", "Professional services", "Venues and bookings", "Medical"] as const;
export type IndustryGroup = (typeof INDUSTRY_GROUPS)[number];
// The section id for a group on /industries, e.g. "home-services".
export const industryAnchor = (group: string) => group.toLowerCase().replace(/[^a-z0-9]+/g, "-");

export type Landing = {
  slug: string;
  kind: "feature" | "industry" | "compare";
  /** Short name for lists and breadcrumbs. */
  name: string;
  metaTitle: string; // 60 characters or fewer
  metaDescription: string; // 155 characters or fewer
  eyebrow: string;
  title: string;
  lead: string;
  business?: boolean;
  pains: Point[];
  helpsTitle: string;
  helps: Point[];
  steps: { title: string; desc: string }[];
  /** Industry pages: the heading they're listed under. */
  group?: IndustryGroup;
  /** The file with the hero's story, when it isn't the kind's own (landing-demo.tsx). */
  scenes?: "trades" | "auto" | "property" | "venues" | "medical";
  /** Drafts show only in `npm run dev`: not built, linked or in the sitemap. */
  draft?: boolean;
  /** Comparison pages: checked facts side by side. */
  versus?: { them: string; title: string; sub: string; rows: { label: string; them?: string; us: string }[]; note?: string; sources: string[] };
  faq: Faq[];
  cta: { title: string; sub: string };
  related: string[]; // paths
};

const ALL: Landing[] = [
  // ---------------------------------------------------------------- features
  {
    slug: "ai-receptionist", kind: "feature", name: "AI receptionist", business: true,
    metaTitle: "AI receptionist for small business · Redial",
    metaDescription: "An AI receptionist that answers every call, knows your business, books callbacks, screens spam and puts important calls through. Keep your number.",
    eyebrow: "AI receptionist", title: "A receptionist that answers every call, day and night.",
    lead: "{agent} answers in your business's name, knows your services and hours, catches every lead after hours and puts the right calls through to you or your team.",
    pains: [
      { icon: "phone-missed", title: "Missed calls are missed jobs", desc: "When you're with a customer, on the road or closed, the next caller tries someone else." },
      { icon: "dollar", title: "A full-time receptionist is a big cost", desc: "And even the best one can only take one call at a time, during business hours." },
      { icon: "clock", title: "Voicemail is where leads go cold", desc: "Few callers leave a message, and those who do wait hours to hear back." },
    ],
    helpsTitle: "What {agent} does on every call",
    helps: [
      { icon: "bot", title: "Answers in your name", desc: "A greeting you choose, a voice you pick, and answers about your services, hours and area." },
      { icon: "search", title: "Finds out who and why", desc: "Every caller is asked who they are and what they need, so you know before you pick up." },
      { icon: "phone-forward", title: "Puts the right calls through", desc: "Important callers ring you or a teammate, with a quick whisper of who's calling. Press 1 to take it." },
      { icon: "calendar", title: "Books callbacks", desc: "When nobody's free, {agent} takes the details and schedules a callback reminder." },
      { icon: "file", title: "Summarizes every call", desc: "Who called, why, what was promised and what's next, in your call log and inbox." },
      { icon: "shield", title: "Screens out spam", desc: "Robocalls and sales pitches never reach your phone. Blocked numbers never get through." },
    ],
    steps: SETUP_STEPS,
    faq: [
      { q: "Does the assistant sound robotic?", a: "No. You choose from natural AI voices and write the greeting, so it sounds like your front desk." },
      { q: "Can I keep my business number?", a: "Yes. Forward your existing number to Redial, or port it over. Customers keep calling the number they know." },
      { q: "What happens to urgent calls?", a: "{agent} puts them through to you or a teammate right away, with a quick summary before you answer." },
      { q: "Is there a free plan?", a: "Yes. Start free with a set of screening minutes each month, and upgrade when you need more." },
    ],
    cta: { title: "Put {agent} on your business line.", sub: "Set up takes about five minutes, and you keep your number." },
    related: ["/features/call-screening", "/features/call-tree", "/for/home-services", "/redial/business"],
  },
  {
    slug: "call-screening", kind: "feature", name: "Call screening",
    metaTitle: "AI call screening · Know who's calling and why · Redial",
    metaDescription: "Redial's AI answers unknown callers, asks who they are and why they're calling, and only rings you when it matters. Robocalls and scams never get through.",
    eyebrow: "AI call screening", title: "Know who's calling, and why, before you answer.",
    lead: "{agent} answers calls from numbers you don't know, finds out what they want and decides with your rules: put it through, take a message or block it.",
    pains: [
      { icon: "bell", title: "Your phone never stops", desc: "Robocalls, warranty pitches and wrong numbers interrupt the calls you actually want." },
      { icon: "phone-missed", title: "You can't ignore unknown numbers", desc: "The doctor's office, the school and new customers all call from numbers you haven't saved." },
      { icon: "shield", title: "Scammers sound convincing", desc: "Some calls are designed to rush you. It's safer when someone checks first." },
    ],
    helpsTitle: "Screening that follows your rules",
    helps: [
      { icon: "check", title: "VIPs ring straight through", desc: "Family, key clients and anyone you choose skip screening entirely." },
      { icon: "search", title: "Unknown callers are asked first", desc: "{agent} asks who's calling and why, then tells you in a sentence." },
      { icon: "ban", title: "Blocked means blocked", desc: "Numbers you block are rejected. Spam never rings your phone." },
      { icon: "message", title: "Messages, not voicemail", desc: "Callers leave a message with {agent}; you get a written summary and the recording." },
      { icon: "headset", title: "Step in any time", desc: "Listen in, send {agent} a private instruction, take over or transfer the call." },
      { icon: "clock", title: "Pause when you want", desc: "Turn screening off and calls ring straight through, then turn it back on." },
    ],
    steps: SETUP_STEPS,
    faq: [
      { q: "Will callers know it's an assistant?", a: "You decide how {agent} introduces itself on incoming calls." },
      { q: "Do I need a new phone?", a: "No. Redial works with the phone and number you already have by forwarding calls." },
      { q: "Can I see every call?", a: "Yes. Every call is in your call log with its status, length, summary and recording when it's recorded." },
    ],
    cta: { title: "Let {agent} screen your next call.", sub: "Start free. Keep your number. Set up in about five minutes." },
    related: ["/features/scam-protection", "/features/ai-receptionist", "/home-phone", "/pricing"],
  },
  {
    slug: "scam-protection", kind: "feature", name: "Scam call protection",
    metaTitle: "Scam call protection for families · Redial",
    metaDescription: "Redial screens unknown calls, asks for your family code word, checks with the real family member and alerts family when it stops a likely scam.",
    eyebrow: "Scam call protection", title: "Scammers never reach the people you love.",
    lead: "Redial answers unknown calls first, checks the story and stops likely scams before the phone rings. Fraud protection is included in every plan, including Free.",
    pains: [
      { icon: "shield", title: "Scams are built to rush you", desc: "Bail money, gift cards, a courier at the door: the story is designed to stop you from thinking." },
      { icon: "users", title: "They pretend to be family", desc: "A crying grandchild or a worried relative is the oldest trick, and voices are easier to fake than ever." },
      { icon: "bell", title: "One call can cost thousands", desc: "Families often find out after the money's gone." },
    ],
    helpsTitle: "How Redial checks a caller",
    helps: [
      { icon: "key", title: "A family code word", desc: "Callers who claim to be family are asked for the word only your family knows." },
      { icon: "phone-forward", title: "It calls the real person", desc: "Redial can call the family member the caller claims to be, to check they're safe." },
      { icon: "search", title: "It knows the scripts", desc: "Bail, gift cards, wire transfers, couriers and fake officials are flagged as likely scams." },
      { icon: "bell", title: "Family gets a text", desc: "When Redial stops a likely scam, the trusted contacts you choose are told right away." },
      { icon: "file", title: "A report for every stopped call", desc: "What was said, why it was flagged and the recording, ready to share with the bank or police." },
      { icon: "check", title: "Real calls still get through", desc: "VIPs ring straight through. Callers who pass the checks are put through or leave a message." },
    ],
    steps: [
      { title: "Set it up for a parent or yourself", desc: "Forward their phone to Redial, or give them a Redial home line." },
      { title: "Choose a code word and trusted contacts", desc: "The code word is never read back. Trusted contacts get alerts." },
      { title: "Redial answers unknown calls first", desc: "Likely scams are stopped and reported; real calls get through." },
    ],
    faq: [
      { q: "Does it cost extra?", a: "No. Fraud protection is included in every Redial plan, including Free." },
      { q: "Can I manage it for my parents?", a: "Yes. Share the line with them and choose what you can see and do from your own phone." },
      { q: "What if it stops a real call?", a: "You'll see it in the call log with the reason and the recording, and you can add the number as a VIP." },
    ],
    cta: { title: "Put Redial between your family and scammers.", sub: "Included free in every plan. Set up in minutes." },
    related: ["/protect", "/features/call-screening", "/home-phone", "/pricing"],
  },
  {
    slug: "call-tree", kind: "feature", name: "Call tree (phone menu)", business: true,
    metaTitle: "Call tree and phone menu (IVR) builder · Redial",
    metaDescription: "Build a phone menu in minutes: greetings, press-1 options, business hours, voicemail and transfers, with AI voices or your own recordings.",
    eyebrow: "Call tree", title: "A phone menu you build in minutes, not weeks.",
    lead: "Design how calls flow, with greetings, menus, business hours, transfers and voicemail, on a visual board. Then publish it to your line.",
    pains: [
      { icon: "clock", title: "Phone menus take forever to change", desc: "Holiday hours or a new department shouldn't mean a support ticket." },
      { icon: "users", title: "Calls land with the wrong person", desc: "Without routing, everyone answers everything." },
      { icon: "mic", title: "Recorded greetings sound dated", desc: "Re-recording every prompt is a chore, so nobody does it." },
    ],
    helpsTitle: "Everything a phone menu needs",
    helps: [
      { icon: "workflow", title: "Drag-and-drop steps", desc: "Greeting, menu, hours, split, transfer, voicemail and more, connected on one board." },
      { icon: "clock", title: "Business hours", desc: "Send after-hours calls to {agent}, voicemail or an on-call phone automatically." },
      { icon: "mic", title: "Greeting Studio", desc: "Record your voice, upload a file or generate a greeting with an AI voice." },
      { icon: "phone-forward", title: "Transfers with a heads-up", desc: "The person who answers hears who's calling before the call connects." },
      { icon: "bot", title: "{agent} as a step", desc: "Hand callers to your AI assistant at any point in the menu." },
      { icon: "file", title: "Every call logged", desc: "See which path each caller took, with summaries and recordings." },
    ],
    steps: [
      { title: "Start from a template", desc: "Main menu, after hours, or a simple greeting and transfer." },
      { title: "Make it yours", desc: "Edit prompts, hours and destinations. Preview every step." },
      { title: "Publish to your line", desc: "Changes go live right away. Edit any time." },
    ],
    faq: [
      { q: "Do I need technical skills?", a: "No. Steps are blocks you connect on a board, and every prompt can be recorded or generated in the browser." },
      { q: "Can the menu send a text?", a: "Yes. A text step can send callers a link or details, from your own line." },
    ],
    cta: { title: "Build your phone menu today.", sub: "Start free and publish your first call tree in minutes." },
    related: ["/recording-studio", "/features/ai-receptionist", "/business-phone", "/pricing"],
  },
  {
    slug: "call-recording", kind: "feature", name: "Call recording and transcripts",
    metaTitle: "Call recording, transcripts and AI summaries · Redial",
    metaDescription: "Record calls and meetings, get speaker-labelled transcripts, summaries and action items automatically, and ask AI about any conversation.",
    eyebrow: "Recording and transcripts", title: "Every call and meeting, written down and searchable.",
    lead: "Redial records your calls and Echo turns them into transcripts with speakers, short summaries and action items, so nothing said on the phone gets lost.",
    pains: [
      { icon: "file", title: "Notes are never complete", desc: "You can't listen, talk and write at the same time." },
      { icon: "search", title: "Details get lost", desc: "Who promised what, and when? It's somewhere in a call last Tuesday." },
      { icon: "users", title: "Your team wasn't there", desc: "Passing on a call means retelling it, and something always drops." },
    ],
    helpsTitle: "From conversation to next steps",
    helps: [
      { icon: "mic", title: "Recorded automatically", desc: "Calls on your Redial line are recorded, with a notice to the other side when you choose." },
      { icon: "file", title: "Transcripts with speakers", desc: "Every recording is transcribed and labelled by speaker and time." },
      { icon: "sparkles", title: "Summaries and action items", desc: "A short overview and a checklist of what was agreed, ready to share." },
      { icon: "search", title: "Search everything", desc: "Find any word across every call and meeting, and jump to the moment." },
      { icon: "bot", title: "Ask Echo", desc: "Ask AI about one conversation or all of them: what did the client want changed?" },
      { icon: "users", title: "Shared with your team", desc: "Share a recording or a whole workspace, and choose who can see what." },
    ],
    steps: [
      { title: "Turn on recording", desc: "On your Redial line, or record meetings in the browser." },
      { title: "Talk as usual", desc: "Echo transcribes and summarizes after the call." },
      { title: "Share and act", desc: "Send the summary, tick off action items, or ask Echo." },
    ],
    faq: [
      { q: "Is recording legal?", a: "Rules differ by state; some require everyone's consent. Redial can play a \"this call may be recorded\" notice, and we recommend keeping it on." },
      { q: "Who can see my recordings?", a: "Only you and the people you share a workspace or line with, by the permissions you choose." },
    ],
    cta: { title: "Never take call notes again.", sub: "Start free with Echo minutes every month." },
    related: ["/features/ai-receptionist", "/pricing?product=echo", "/developers", "/faq"],
  },
  {
    slug: "business-texting", kind: "feature", name: "Business texting", business: true,
    metaTitle: "Business texting from your business number · Redial",
    metaDescription: "Text customers from your business number: replies in one inbox, scheduled texts, STOP handling, and texts from your phone menu. Priced per text.",
    eyebrow: "Business texting", title: "Text customers from your business number.",
    lead: "Send and receive texts on your Redial line, schedule reminders and reply from one shared inbox, without giving out your personal cell.",
    pains: [
      { icon: "phone-missed", title: "Customers would rather text", desc: "Many people won't call back, but they'll answer a text." },
      { icon: "lock", title: "Your cell number is everywhere", desc: "Texting from a personal phone mixes work and life, and leaves with the employee." },
      { icon: "clock", title: "Reminders fall through", desc: "Appointment reminders sent by hand get forgotten." },
    ],
    helpsTitle: "Texting built into your line",
    helps: [
      { icon: "message", title: "One inbox", desc: "Every conversation on your line in one place, with notifications on new replies." },
      { icon: "calendar", title: "Scheduled texts", desc: "Write it now, send it at the right time, from the line's own number." },
      { icon: "ban", title: "STOP handled for you", desc: "People who reply STOP aren't texted again; HELP gets a help message." },
      { icon: "workflow", title: "Texts from your phone menu", desc: "A call tree step can text a caller a link or details." },
      { icon: "dollar", title: "Simple pricing", desc: "Free texts each month, then packs or monthly plans. Incoming texts always arrive." },
      { icon: "users", title: "Shared with your team", desc: "Everyone who shares the line can see and reply, by permission." },
    ],
    steps: SETUP_STEPS,
    faq: [
      { q: "Can I text from my existing number?", a: "Yes, once your number is on Redial (ported, or a new Redial number). Forwarded numbers send from your Redial number." },
      { q: "Do incoming texts count?", a: "Every segment sent or received counts toward your texts, but incoming texts always arrive, even at zero." },
    ],
    cta: { title: "Start texting from your business line.", sub: "Free texts every month. No new phone needed." },
    related: ["/features/ai-receptionist", "/pricing", "/numbers", "/redial/business"],
  },

  // -------------------------------------------------------------- industries
  {
    slug: "insurance", kind: "industry", group: "Professional services", name: "Insurance agencies", business: true,
    metaTitle: "AI receptionist for insurance agencies · Redial",
    metaDescription: "Answer every quote request and claim call, screen spam, route to the right producer and keep a recorded, summarized record of every conversation.",
    eyebrow: "For insurance agencies", title: "Every quote request answered. Every call on the record.",
    lead: "{agent} answers when your producers are busy, gathers the basics for a quote, sends claims to the right person and keeps a summary and recording of every call.",
    pains: [
      { icon: "phone-missed", title: "Quote calls go to the next agency", desc: "Shoppers call several agencies. The first one to answer usually wins." },
      { icon: "clock", title: "Renewal season floods the phones", desc: "Service calls crowd out the new business you want." },
      { icon: "file", title: "\"What did we tell them?\"", desc: "Without a record, every disputed call is your word against theirs." },
    ],
    helpsTitle: "Built for a busy agency",
    helps: [
      { icon: "search", title: "Quote basics captured", desc: "Name, coverage type, renewal date and the best time to call back, in every summary." },
      { icon: "phone-forward", title: "Claims go to the right desk", desc: "Route claims, service and new business to the right producer or CSR." },
      { icon: "mic", title: "A record of every call", desc: "Recordings and transcripts, with the notice played when you choose." },
      { icon: "calendar", title: "Callbacks scheduled", desc: "When everyone's busy, {agent} books a callback so the lead doesn't cool." },
      { icon: "message", title: "Texts from the agency line", desc: "Send document reminders and follow-ups from your business number." },
      { icon: "shield", title: "Spam screened out", desc: "Vendor pitches and robocalls never reach your producers." },
    ],
    steps: SETUP_STEPS,
    faq: [
      { q: "Can calls go to different producers?", a: "Yes. Use a call tree or transfers to send each caller to the right person, with a whisper before they answer." },
      { q: "Are calls recorded?", a: "When you turn recording on. Redial can play a recording notice; check your state's consent rules." },
    ],
    cta: { title: "Answer every quote call.", sub: "Start free and keep your agency's number." },
    related: ["/features/ai-receptionist", "/features/call-recording", "/features/call-tree", "/redial/business"],
  },
  {
    slug: "home-services", kind: "industry", group: "Home services", name: "Home services and trades", business: true,
    metaTitle: "AI answering service for contractors and trades · Redial",
    metaDescription: "Plumbers, HVAC, electricians and contractors: catch every job while you're on site. Redial answers, qualifies the job and books the callback.",
    eyebrow: "For home services and trades", title: "Catch every job while you're on the job.",
    lead: "You can't answer from a ladder. {agent} picks up, finds out what's wrong, where and how urgent, and puts emergencies through to you.",
    pains: [
      { icon: "hammer", title: "Your hands are full", desc: "Every call you miss on site is a job for the next company on the list." },
      { icon: "clock", title: "After-hours calls are the urgent ones", desc: "Burst pipes and dead AC don't wait for office hours." },
      { icon: "bell", title: "Spam wastes your breaks", desc: "Lead-gen pitches and robocalls eat the few minutes you have." },
    ],
    helpsTitle: "A dispatcher in your pocket",
    helps: [
      { icon: "search", title: "Job details captured", desc: "What's wrong, the address, the best number to reach them, and how urgent it is." },
      { icon: "phone-forward", title: "Emergencies ring through", desc: "Urgent calls ring you right away, with a one-line summary first." },
      { icon: "calendar", title: "Callbacks booked", desc: "Routine jobs get a callback time so the customer doesn't keep shopping." },
      { icon: "home", title: "Your service area", desc: "{agent} knows where you work and what you do, and says so." },
      { icon: "message", title: "Text the customer", desc: "Send arrival windows and follow-ups from your business number." },
      { icon: "users", title: "Share with the crew", desc: "Give the office or a partner access to the line, with the permissions you choose." },
    ],
    steps: SETUP_STEPS,
    faq: [
      { q: "Can it tell an emergency from a routine call?", a: "Yes. You describe what counts as urgent, and {agent} puts those calls through and takes details for the rest." },
      { q: "Do I need a new number?", a: "No. Forward your existing number to Redial when you're busy, or all the time." },
    ],
    cta: { title: "Never lose a job to voicemail.", sub: "Start free. Set up from your truck in five minutes." },
    related: ["/features/ai-receptionist", "/features/business-texting", "/business-phone", "/redial/business"],
  },
  {
    slug: "real-estate", kind: "industry", group: "Real estate", name: "Real estate agents", business: true,
    metaTitle: "AI receptionist for real estate agents · Redial",
    metaDescription: "Answer every buyer and seller call during showings, capture the property and timeline, and get a summary before you call back.",
    eyebrow: "For real estate", title: "Answer every buyer while you're at a showing.",
    lead: "{agent} picks up when you can't, asks which property and what they're looking for, and sends you a summary so your callback is the first good conversation.",
    pains: [
      { icon: "phone-missed", title: "Sign calls come at the worst time", desc: "Buyers call from the curb while you're mid-showing." },
      { icon: "clock", title: "Speed wins the client", desc: "The agent who answers first usually gets the appointment." },
      { icon: "file", title: "Details get muddled", desc: "Which listing? Pre-approved? Selling first? It's hard to keep straight." },
    ],
    helpsTitle: "Your assistant between showings",
    helps: [
      { icon: "search", title: "Property and timeline", desc: "Which listing, budget, financing and when they want to move, in every summary." },
      { icon: "phone-forward", title: "Hot leads ring through", desc: "Ready-to-buy callers ring you; others get a booked callback." },
      { icon: "calendar", title: "Callbacks booked", desc: "When you can't talk, {agent} books a callback so the buyer doesn't move on." },
      { icon: "message", title: "Text from your line", desc: "Send listing links and follow-ups from your business number." },
      { icon: "users", title: "Share with your team", desc: "Give your assistant or partner agent access to the line." },
      { icon: "shield", title: "Spam screened out", desc: "Lead-gen pitches and robocalls don't interrupt your day." },
    ],
    steps: SETUP_STEPS,
    faq: [
      { q: "Can it answer questions about my listings?", a: "Tell {agent} about your active listings and it can share the basics and take the caller's details." },
      { q: "Will it book showings?", a: "{agent} takes the request and books a callback; you confirm the showing." },
    ],
    cta: { title: "Be the agent who always answers.", sub: "Start free and keep your number." },
    related: ["/features/ai-receptionist", "/features/business-texting", "/features/call-recording", "/redial/business"],
  },
  {
    slug: "law-firms", kind: "industry", group: "Professional services", name: "Law firms", business: true,
    metaTitle: "AI receptionist and call intake for law firms · Redial",
    metaDescription: "Answer every potential client, capture the matter type and contact details, screen out solicitors and route urgent calls to the right attorney.",
    eyebrow: "For law firms", title: "Every potential client answered, every time.",
    lead: "{agent} answers when your staff can't, gathers the basics of the matter, screens out solicitors and puts urgent calls through to the right attorney.",
    pains: [
      { icon: "phone-missed", title: "Prospective clients call once", desc: "If nobody answers, they call the next firm in the search results." },
      { icon: "clock", title: "Intake eats billable time", desc: "Attorneys and paralegals answering every call means less time on cases." },
      { icon: "bell", title: "Solicitors and spam", desc: "Marketing pitches crowd out the calls that matter." },
    ],
    helpsTitle: "Intake that never sleeps",
    helps: [
      { icon: "search", title: "Matter basics captured", desc: "Name, contact details, type of matter and how they heard about you." },
      { icon: "phone-forward", title: "Urgent calls routed", desc: "Existing clients and urgent matters ring the right attorney with a whisper first." },
      { icon: "calendar", title: "Consultations requested", desc: "{agent} takes the request and books a callback for your intake team." },
      { icon: "file", title: "Summaries for the file", desc: "A written summary of every call, ready for your case management system." },
      { icon: "shield", title: "Solicitors screened", desc: "Vendors and robocalls are blocked or take a message." },
      { icon: "lock", title: "Private by design", desc: "Calls are visible only to the people you share the line with." },
    ],
    steps: SETUP_STEPS,
    faq: [
      { q: "Does it give legal advice?", a: "No. {agent} takes details and routes calls; it tells callers an attorney will follow up." },
      { q: "Can I control who sees calls?", a: "Yes. Share the line with staff and choose what each person can see and do." },
    ],
    cta: { title: "Answer every potential client.", sub: "Start free and keep your firm's number." },
    related: ["/features/ai-receptionist", "/features/call-recording", "/features/call-tree", "/redial/business"],
  },

  ...INDUSTRIES,
  ...COMPARISONS,
];

export const LANDINGS: Landing[] = ALL.filter((l) => !l.draft || process.env.NODE_ENV === "development");

export const landing = (kind: Landing["kind"], slug: string) => LANDINGS.find((l) => l.kind === kind && l.slug === slug);
export const BASE: Record<Landing["kind"], string> = { feature: "/features", industry: "/for", compare: "/vs" };
export const landingPath = (l: Landing) => `${BASE[l.kind]}/${l.slug}`;

// Ad landing pages (/lp/<slug>): a focused version of one page above, with
// the ad's headline and a promo code on signup so each
// campaign's signups can be told apart. Not indexed (robots noindex).
export type AdLanding = { slug: string; base: string; headline: string; lead: string; promo?: string };
export const AD_LANDINGS: AdLanding[] = [
  { slug: "ai-receptionist", base: "feature/ai-receptionist", headline: "Never miss another customer call.", lead: "{agent}, your AI receptionist, answers every call, screens spam and puts the important ones through. Start free and keep your number." },
  { slug: "scam-protection", base: "feature/scam-protection", headline: "Stop scam calls before they reach your family.", lead: "Redial answers unknown calls first, checks the family code word and alerts you when it stops a likely scam. Free in every plan." },
  { slug: "ringcentral-alternative", base: "compare/ringcentral", headline: "Skip the bloated phone system.", lead: "{agent} answers, screens and sums up every call. Bolt it onto the phones you have, and be live in minutes." },
];
