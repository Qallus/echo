// Live Agent landing pages (/live-agents/for/<slug>): three that invite people
// to become Live Agents, and two that show the Agent Desk. Never promise an
// income or bookings. `soon` marks what the Agent Desk doesn't do yet
// (components/live-agents/agent-phone.tsx is what it does today).

export type AgentIcon = "clock" | "home" | "dollar" | "mic" | "shield" | "bot" | "wifi" | "calendar" | "map" | "users" | "list" | "chat" | "phone" | "box" | "switch" | "file" | "star" | "pause";
export type AgentPoint = { icon: AgentIcon; title: string; desc: string; soon?: boolean };

export type AgentLanding = {
  slug: string;
  name: string;
  metaTitle: string; // 60 characters or fewer
  metaDescription: string; // 155 characters or fewer
  eyebrow: string;
  title: string;
  lead: string;
  /** "join" invites agents; "desk" and "playbook" show the Agent Desk. */
  kind: "join" | "desk" | "playbook";
  points: { title: string; items: AgentPoint[] };
  honest?: { title: string; items: string[] };
  faq: { q: string; a: string }[];
  cta: { title: string; sub: string };
};

const MONEY = { q: "How much will I make?", a: "That depends on your rate, your hours and how many businesses book you. Redial doesn't promise bookings or income. You see your take-home amount on every offer before you say yes." };
const JOB = { q: "Is this a job with Redial?", a: "No. Live Agents work for themselves. You pick your clients, hours and rates, and you handle your own taxes." };
const NEED = { q: "What do I need?", a: "A headset, good internet, a computer or phone, and a quiet place to talk. You'll also verify your ID." };

export const AGENT_LANDINGS: AgentLanding[] = [
  {
    slug: "stay-at-home-moms", name: "Live Agents for stay-at-home moms", kind: "join",
    metaTitle: "Work from home answering calls for moms · Redial",
    metaDescription: "Answer calls for businesses from home, in the hours you choose. Set your own rates, pause any time, and keep your personal number private.",
    eyebrow: "For stay-at-home moms", title: "Work that fits between drop-off and pickup.",
    lead: "Answer calls for real businesses from a quiet spot at home. You choose the hours, you set the rate, and you log off when the school bell rings.",
    points: { title: "Made for a full house", items: [
      { icon: "clock", title: "Your hours", desc: "School hours, nap time or after bedtime. You pick." },
      { icon: "pause", title: "Pause any time", desc: "Sick day or summer break? Pause your listing." },
      { icon: "home", title: "No drive, no uniform", desc: "Answer in your browser from home." },
      { icon: "dollar", title: "Your rates", desc: "By the minute, hour or month. You see your pay first." },
      { icon: "shield", title: "Your number stays private", desc: "Businesses and callers never see it." },
      { icon: "bot", title: "AI answers first", desc: "It screens calls and finds out why they're calling." },
    ] },
    honest: { title: "Good to know", items: ["You need a quiet room while your phone is on.", "Only turn on the hours you can really cover.", "Dads, grandparents and caregivers are welcome too."] },
    faq: [{ q: "What if my child needs me?", a: "Turn your phone off and calls stop ringing you. For a booked shift, message the business as early as you can." }, MONEY, JOB, NEED],
    cta: { title: "Your quiet hours could be work hours.", sub: "Build your profile in about 15 minutes." },
  },
  {
    slug: "extra-income", name: "Live Agents for extra income", kind: "join",
    metaTitle: "Earn extra income answering calls · Redial",
    metaDescription: "Have a good phone voice and some free hours? Set your rate, answer calls for businesses from home, and get paid weekly through Stripe.",
    eyebrow: "For people who want extra income", title: "Turn your free hours into paid calls.",
    lead: "Keep your day job. Answer calls for businesses on evenings, weekends or whenever you have time, at a rate you set.",
    points: { title: "A side job you control", items: [
      { icon: "calendar", title: "Evenings and weekends", desc: "Many businesses need help when their office is closed." },
      { icon: "dollar", title: "Name your rate", desc: "By the minute, hour or month." },
      { icon: "star", title: "Build a name", desc: "Good reviews help businesses choose you again." },
      { icon: "users", title: "More than one client", desc: "Work with as many as you can cover." },
      { icon: "switch", title: "One switch to start", desc: "Turn on Available now when you have time." },
      { icon: "shield", title: "Paid through Redial", desc: "Businesses pay Redial. Redial pays you weekly by Stripe." },
    ] },
    honest: { title: "Good to know", items: ["You're paid for work businesses book. Bookings aren't guaranteed.", "Payouts come after a short hold.", "Check that your day job allows side work."] },
    faq: [MONEY, { q: "How does Redial make money?", a: "Redial keeps a percentage of your rate. Every offer shows what you take home." }, JOB, NEED],
    cta: { title: "Put your phone voice to work.", sub: "It's free to make a profile." },
  },
  {
    slug: "digital-nomads", name: "Live Agents for digital nomads", kind: "join",
    metaTitle: "Remote phone work for digital nomads · Redial",
    metaDescription: "Take your phone work with you. Answer business calls from your laptop, set hours by time zone, and keep your clients as you travel.",
    eyebrow: "For digital nomads", title: "New city. Same clients.",
    lead: "Your desk is a laptop and a headset. Answer business calls from your browser, wherever you have good internet and a quiet room.",
    points: { title: "Work that travels", items: [
      { icon: "wifi", title: "A browser is enough", desc: "No desk phone and no office line to move." },
      { icon: "map", title: "Your time zone, your edge", desc: "Morning where you are may be after hours for a client." },
      { icon: "phone", title: "One number for clients", desc: "Calls reach your desk, not your local SIM card." },
      { icon: "calendar", title: "Plan around flights", desc: "Change your weekly hours or pause your listing." },
      { icon: "users", title: "Keep your clients", desc: "Monthly clients stay with you as you move." },
      { icon: "dollar", title: "Paid weekly", desc: "To your US bank account, through Stripe." },
    ] },
    honest: { title: "Good to know", items: ["Right now, payouts need a US Stripe account and US bank account.", "Test your internet before you turn your phone on.", "Working in another country can need a visa, and some businesses may want US-based agents. Check both first."] },
    faq: [{ q: "Can I work from any country?", a: "That depends on local work and tax rules, and on the business you work for. Redial payouts are US only for now." }, { q: "What if the Wi-Fi drops?", a: "If you don't pick up in about 20 seconds, the caller goes to the business's backup, such as a message. Turn your phone off when your internet is shaky." }, MONEY, JOB, NEED],
    cta: { title: "Pack your headset.", sub: "Build your profile in about 15 minutes." },
  },
  {
    slug: "agent-desk", name: "The Agent Desk", kind: "desk",
    metaTitle: "The Agent Desk for Live Agents · Redial",
    metaDescription: "See how the Agent Desk helps Live Agents answer for any business: who's calling, what to say, and, coming soon, who to transfer to and what to sell.",
    eyebrow: "The Agent Desk", title: "Know the business before you say hello.",
    lead: "Every client you answer for, on one screen. See who's calling and why, and how the business wants you to answer. The full play-by-play is on the way.",
    points: { title: "What's on your desk", items: [
      { icon: "phone", title: "Phone in your browser", desc: "Answer, mute and hang up." },
      { icon: "bot", title: "Why they're calling", desc: "What Redial learned before the call reached you." },
      { icon: "file", title: "How to answer", desc: "The business's own script opens with the call." },
      { icon: "users", title: "All your clients", desc: "Offers, bookings and messages in one place." },
      { icon: "list", title: "Call sequence", desc: "Each step of the call, in order.", soon: true },
      { icon: "chat", title: "Talk track", desc: "What to say now, and answers to hard questions.", soon: true },
      { icon: "switch", title: "People and extensions", desc: "Who is free, and one tap to reach them.", soon: true },
      { icon: "clock", title: "Transfer queues", desc: "How many are waiting, and for how long.", soon: true },
      { icon: "box", title: "Products and services", desc: "Prices and details the business wants you to share.", soon: true },
    ] },
    faq: [{ q: "Can I use all of this today?", a: "Not all of it. Today you get the browser phone, the caller's number and reason, and the business's script. Items marked Coming soon are still being built." }, { q: "Can I answer for more than one business?", a: "Yes. Each call shows which business it's for, so you always greet callers the right way." }, NEED],
    cta: { title: "Get your own Agent Desk.", sub: "Make your profile now and be ready as new tools arrive." },
  },
  {
    slug: "business-playbook", name: "Your business playbook", kind: "playbook",
    metaTitle: "Give Live Agents your playbook · Redial",
    metaDescription: "Live Agents answer your way. Share your script today. Call steps, people, extensions, queues and products are coming soon to the Agent Desk.",
    eyebrow: "For businesses that hire Live Agents", title: "They don't work in your office. They'll sound like they do.",
    lead: "Write down how you want calls answered, and it opens on your Live Agent's screen when the phone rings. Soon you'll be able to share your whole playbook.",
    points: { title: "What you can share", items: [
      { icon: "file", title: "Your script", desc: "Your greeting, common answers and rules, sent with the booking." },
      { icon: "bot", title: "The reason for the call", desc: "Redial passes along what it learned." },
      { icon: "shield", title: "Private numbers", desc: "Your agent takes calls on Redial, not a personal phone." },
      { icon: "list", title: "Call sequence", desc: "The steps you want followed, in order.", soon: true },
      { icon: "chat", title: "Talk track", desc: "The words you like, and answers to tough questions.", soon: true },
      { icon: "switch", title: "Team and extensions", desc: "Who takes what, and who is free now.", soon: true },
      { icon: "clock", title: "Transfer queues", desc: "Sales, service or billing, with wait times.", soon: true },
      { icon: "box", title: "Products and services", desc: "Prices, details and what not to promise.", soon: true },
    ] },
    faq: [{ q: "What can a Live Agent see today?", a: "Your business name, the caller's number, the reason Redial captured, and the script you wrote. The rest of the playbook is coming soon." }, { q: "Can a Live Agent transfer a call to my team today?", a: "Not from the Agent Desk yet. Transfer tools are coming soon." }, { q: "What if the agent doesn't answer?", a: "After about 20 seconds the caller goes to your backup, such as leaving a message." }],
    cta: { title: "Find your Live Agent.", sub: "Listen to voices, compare rates and send your script." },
  },
];

export const agentLandingPath = (p: AgentLanding) => `/live-agents/for/${p.slug}`;
