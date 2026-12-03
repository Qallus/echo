import { SETUP_STEPS } from "./industries";
import type { Landing } from "./landing";

// Comparison pages (/vs/*). A competitor's facts come only from its own site,
// read on PRICES_CHECKED; everything else is about Redial, or a general
// opinion that isn't stated as a fact about the other company.
export const PRICES_CHECKED = "December 3, 2026";

// How Live Agents are billed, under Redial's price on every comparison page.
// Agents set their own rates (see /live-agents/how-it-works#pricing).
export const LIVE_AGENT_BILLING = [
  { label: "On demand", text: "Pay by the minute, only while they're on a call" },
  { label: "Shifts", text: "Pay by the hour for the times you book" },
  { label: "Monthly", text: "One monthly price for a block of hours" },
];

export const COMPARISONS: Landing[] = [
  {
    slug: "ringcentral", kind: "compare", name: "Redial vs RingCentral", business: true,
    metaTitle: "RingCentral alternative, built with AI first · Redial",
    metaDescription: "Stop looking. One line with an AI receptionist is $25 a month on Redial. RingCentral Core with AI Receptionist starts at $69.",
    eyebrow: "Redial vs RingCentral", title: "Skip RingCentral. Redial is the future of your phone.",
    lead: "You don't need a bigger phone system. You need your calls answered. Redial was built with AI from day one, and you can run it yourself in minutes.",
    pains: [
      { icon: "dollar", title: "Stop paying for bloat", desc: "Why buy a suite full of old features your business will never open?" },
      { icon: "workflow", title: "No degree required", desc: "Building a phone menu shouldn't take an IT person. In Redial you draw it on one screen." },
      { icon: "clock", title: "Minutes, not days", desc: "Forward your calls, describe your business, and you're live." },
    ],
    helpsTitle: "Why your search ends here",
    helps: [
      { icon: "bot", title: "AI is the foundation", desc: "{agent} answers, screens, takes messages and puts the right calls through. It's included." },
      { icon: "headset", title: "Control it live", desc: "Listen in, coach the assistant, take over or transfer, all on the same call." },
      { icon: "workflow", title: "Menus anyone can build", desc: "Hours, menus and transfers on a board you can read at a glance." },
      { icon: "shield", title: "Scam protection built in", desc: "Scam checks and caller verification come with every plan." },
      { icon: "file", title: "Every call written up", desc: "Summaries after each call, and transcripts when it's recorded." },
      { icon: "users", title: "Talk to the builders", desc: "Your questions go to the team that makes Redial." },
    ],
    steps: [
      { title: "Bolt it on today", desc: "Forward your calls to Redial. Your current system stays just as it is." },
      { title: "Tell {agent} about your business", desc: "Hours, services and who to put through, in plain English." },
      { title: "Drop the old system", desc: "Move your number over whenever you're ready." },
    ],
    versus: {
      them: "RingCentral", title: "Less than half the price", sub: "One business line with an AI receptionist, paid month to month.",
      rows: [
        { label: "Monthly total", them: "$69 (Core $30 + AI Receptionist from $39)", us: "$25 a month per line" },
        { label: "AI receptionist", them: "Add-on, starts at $39 a month", us: "Included" },
        { label: "AI minutes", them: "100 a month", us: "300 a month" },
        { label: "Extra local number", them: "$4.99 a month", us: "$2.50 a month with a plan" },
      ],
      note: "RingCentral's list prices before promotions. Redial price is for Business Phone. Plan features differ. With more users, or when paid yearly, the totals change.",
      sources: ["ringcentral.com/office/plansandpricing.html", "ringcentral.com/pricing/ai-receptionist"],
    },
    faq: [
      { q: "Can I keep RingCentral while I try Redial?", a: "Yes. Forward unanswered calls to Redial and keep everything else the same." },
      { q: "Can I bring my number?", a: "Yes. Keep forwarding, or port your number to Redial when you're ready." },
      { q: "We're just starting out. Can we still use it?", a: "Yes. Get a new number and desk phones, or use the phone in your pocket." },
    ],
    cta: { title: "Stop looking. Start answering.", sub: "Live in minutes, on the number you already have." },
    related: ["/features/ai-receptionist", "/business-phone", "/pricing", "/vs/dialpad"],
  },
  {
    slug: "dialpad", kind: "compare", name: "Redial vs Dialpad", business: true,
    metaTitle: "Dialpad alternative that answers your calls · Redial",
    metaDescription: "Stop looking. Redial answers, screens and writes up every call, with clear pricing, live control and setup in minutes. Keep your number.",
    eyebrow: "Redial vs Dialpad", title: "Skip Dialpad. Get the phone that answers itself.",
    lead: "Redial is an AI assistant made for modern businesses. It picks up, helps the caller and hands you the calls that matter.",
    pains: [
      { icon: "dollar", title: "No quote needed", desc: "See the price, pick a plan, and go. AI answering is part of it." },
      { icon: "users", title: "Built for your size", desc: "You shouldn't need call center software to answer a customer." },
      { icon: "clock", title: "Minutes, not days", desc: "If you can fill in a form, you can run Redial." },
    ],
    helpsTitle: "Why your search ends here",
    helps: [
      { icon: "bot", title: "It answers for you", desc: "{agent} picks up, asks who's calling and why, and follows your rules." },
      { icon: "headset", title: "Step in live", desc: "Listen, coach, take over or transfer from your phone." },
      { icon: "workflow", title: "Draw your phone menu", desc: "No manuals. Change it whenever you like." },
      { icon: "file", title: "Every call written up", desc: "Summaries, plus transcripts and action items when recorded." },
      { icon: "shield", title: "Scam protection built in", desc: "In every plan, for you and your team." },
      { icon: "users", title: "Talk to the builders", desc: "Your questions go to the team that makes Redial." },
    ],
    steps: [
      { title: "Bolt it on today", desc: "Forward unanswered calls and keep your current setup." },
      { title: "Tell {agent} about your business", desc: "Services, hours and who to put through." },
      { title: "Switch when you're ready", desc: "Port your number, or keep forwarding." },
    ],
    versus: {
      them: "Dialpad", title: "Straight answers on price", sub: "What an AI agent on your phone line costs.",
      rows: [
        { label: "Monthly price with AI", them: "Custom pricing for the AI agent", us: "$25 a month per line" },
        { label: "How AI is billed", them: "A pool of AI agent credits", us: "300 AI minutes included" },
      ],
      note: "Dialpad's phone seats, listed from $15 a user a month, are priced separately. Redial price is for Business Phone. Plan features differ.",
      sources: ["dialpad.com/pricing"],
    },
    faq: [
      { q: "Do I have to switch everything?", a: "No. Forward calls to Redial and use both, then move over when you're ready." },
      { q: "Does Redial record and transcribe calls?", a: "Yes. Recorded calls get transcripts, summaries and action items through Echo." },
    ],
    cta: { title: "Your next call can be answered by Redial.", sub: "Live in minutes, on the number you already have." },
    related: ["/features/ai-receptionist", "/features/call-recording", "/pricing", "/vs/ringcentral"],
  },
  {
    slug: "google-voice", kind: "compare", name: "Redial vs Google Voice",
    metaTitle: "Google Voice alternative with an AI assistant · Redial",
    metaDescription: "Stop looking. Redial is an AI assistant on your line that talks to callers, stops likely scams and sends you a summary. Keep your number.",
    eyebrow: "Redial vs Google Voice", title: "You have a number. Now get an assistant.",
    lead: "Redial talks with your callers, finds out what they want, stops likely scams and gets you on the line when it matters.",
    pains: [
      { icon: "bell", title: "Stop guessing who it is", desc: "{agent} finds out who's calling and why before you decide." },
      { icon: "phone-missed", title: "Voicemail is over", desc: "Get a short summary, not a rambling message." },
      { icon: "shield", title: "Protect your family", desc: "A family code word helps catch callers pretending to be someone you love." },
    ],
    helpsTitle: "Why your search ends here",
    helps: [
      { icon: "bot", title: "A real conversation", desc: "{agent} asks, listens and acts on your rules." },
      { icon: "check", title: "VIPs ring straight through", desc: "Family and key contacts skip screening." },
      { icon: "key", title: "Family code word", desc: "Callers claiming to be family are asked for it." },
      { icon: "headset", title: "Take over any time", desc: "Listen in, or take the call from the assistant." },
      { icon: "file", title: "Every call written up", desc: "Read it in seconds." },
      { icon: "briefcase", title: "Grows with you", desc: "Personal today, a business line or home phone tomorrow." },
    ],
    steps: SETUP_STEPS,
    versus: {
      them: "Google Voice", title: "More than a second number", sub: "Who helps when somebody calls you.",
      rows: [
        { label: "Answering", them: "Auto attendants, on Standard ($20 a month) and up", us: "An AI assistant that talks with callers, from $12 a month" },
        { label: "Business line", them: "$10 to $30 a user a month, plus Google Workspace", us: "$25 a month per line, with 300 AI minutes" },
        { label: "Family code word", them: "Not listed on its plans page", us: "Included" },
      ],
      note: "Regular monthly prices before promotions. Google Voice also has a free personal plan and a $10 plan. Plan features differ.",
      sources: ["workspace.google.com/products/voice"],
    },
    faq: [
      { q: "Can I use Redial with my Google Voice number?", a: "If your Google Voice number forwards to a phone, you can forward that phone's missed calls to Redial." },
      { q: "Is Google Voice cheaper?", a: "Its basic plans can be. With Redial you're paying for an assistant that answers, not only a number." },
    ],
    cta: { title: "Let {agent} answer your next unknown call.", sub: "Live in about five minutes." },
    related: ["/features/call-screening", "/features/scam-protection", "/home-phone", "/pricing"],
  },
  {
    slug: "smith-ai", kind: "compare", name: "Redial vs Smith.ai", business: true,
    metaTitle: "Smith.ai alternative you control live · Redial",
    metaDescription: "Stop looking. Redial Business is $29 a month with 300 AI minutes. Smith.ai's Pro AI plan is $150 for 75 calls. Step in live any time.",
    eyebrow: "Redial vs Smith.ai", title: "Skip Smith.ai. Stop paying by the call.",
    lead: "Redial answers every call, lets you watch and take over live, and costs a fraction of Smith.ai's Pro AI plan.",
    pains: [
      { icon: "dollar", title: "Don't pay more for every ring", desc: "When you pay by the call, a busy phone costs you. Redial plans include minutes." },
      { icon: "headset", title: "Your calls, your control", desc: "Hear it as it happens, guide the assistant, or take over." },
      { icon: "clock", title: "Change it in seconds", desc: "New hours? New service? Update it yourself." },
    ],
    helpsTitle: "Why your search ends here",
    helps: [
      { icon: "bot", title: "AI from the ground up", desc: "{agent} answers, screens, takes details and books callbacks." },
      { icon: "headset", title: "Live control", desc: "Listen, send private notes, take over or transfer." },
      { icon: "users", title: "People when you want them", desc: "Hire a Live Agent for the calls that need a human." },
      { icon: "workflow", title: "Run it yourself", desc: "Edit your assistant, hours and menus any time." },
      { icon: "file", title: "Every call written up", desc: "Summaries for you and your team." },
      { icon: "shield", title: "Scam protection built in", desc: "In every plan." },
    ],
    steps: SETUP_STEPS,
    versus: {
      them: "Smith.ai", title: "$29, not $150", sub: "An AI receptionist for a small business, paid month to month.",
      rows: [
        { label: "Monthly price", them: "$150 (Pro, AI-first)", us: "$29 (Business)" },
        { label: "What's included", them: "75 calls", us: "300 AI minutes (like 75 calls of 4 minutes)" },
        { label: "Lowest price", them: "$50 for 25 calls (Basic)", us: "$25 a month per line, with 300 AI minutes (Business Phone)" },
      ],
      note: "Smith.ai's AI-first plans. Plan features differ: its Pro plan includes onboarding, and it also sells plans staffed by people. Redial Live Agents cost extra.",
      sources: ["smith.ai/pricing/ai-receptionist"],
    },
    faq: [
      { q: "Can a real person answer my calls?", a: "Yes. Book a Live Agent by the minute, shift or month; your AI answers first and hands callers over." },
      { q: "Can I keep my number?", a: "Yes. Forward it to Redial or port it over." },
    ],
    cta: { title: "Stop paying by the call.", sub: "Live in minutes, on the number you already have." },
    related: ["/features/ai-receptionist", "/live-agents", "/pricing", "/vs/ringcentral"],
  },
];
