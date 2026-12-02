// Echo's catalog types and helpers. The catalog itself lives in the database
// (catalog_products / catalog_prices, edited in Admin > Billing); the server
// loads it (catalog-server.ts) and pages hand it to the browser (CatalogSync).
// SEED_PRODUCTS is the starting catalog and the fallback if the database is
// unreachable (inactive items stay hidden from customers: they're for sale
// once built). Each price key is its Stripe lookup_key. Amounts are US cents.

export type Interval = "month" | "year";
export type Kind = "plan" | "bolt_on" | "pack" | "service";
// What a product's minutes count: Echo transcription, or Redial AI screening.
export type Meter = "transcription" | "redial" | "sms";
// Which product it belongs to. Someone can hold one plan in each line.
export type Line = "echo" | "redial";

// Graduated per-seat tiers (Stripe "graduated" tiered pricing).
export type Tier = { upTo: number | null; unitAmount: number };

export type Price = {
  key: string; // Stripe lookup_key
  interval: Interval | null; // null = one-time
  unitAmount?: number;
  tiers?: Tier[];
  active?: boolean;
};

export type Product = {
  id: string;
  kind: Kind;
  name: string;
  tagline: string;
  features?: string[];
  perSeat?: boolean;
  minutes?: number | null; // plans: per month (per seat when perSeat); packs: minutes added; Redial bolt-on: screening minutes a month
  meter?: Meter;
  line?: Line; // default: redial when meter is redial, else echo
  echoMinutes?: number | null; // a Redial plan's included Echo transcription minutes (per seat when perSeat)
  phones?: number | null; // Redial phone service: desk, cordless or Wi-Fi phones included (per line when perSeat)
  active?: boolean;
  prices: Price[];
};

export const lineOf = (p: Product): Line => p.line ?? (p.meter === "redial" ? "redial" : "echo");
export const LINE_NAME: Record<Line, string> = { redial: "Redial", echo: "Echo" };

export const SEED_PRODUCTS: Product[] = [
  {
    id: "redial_personal", kind: "plan", line: "redial", meter: "redial", minutes: 100, name: "Redial Personal", tagline: "Your own cell, without the interruptions.",
    features: ["100 AI screening minutes a month", "Your assistant answers unknown callers for you", "Listen in, guide your assistant, take over or transfer", "Callbacks and a summary of every call", "VIP and block lists", "Echo recordings and transcripts included"],
    prices: [{ key: "redial_personal_monthly", interval: "month", unitAmount: 1200 }, { key: "redial_personal_annual", interval: "year", unitAmount: 12000 }],
  },
  {
    id: "redial_business", kind: "plan", line: "redial", meter: "redial", minutes: 300, perSeat: true, name: "Redial Business", tagline: "An assistant on the line for every customer.",
    features: ["300 AI screening minutes a month per line", "Your assistant knows your services, hours and FAQs", "Transfer calls to your team", "Share a line with teammates", "Summaries ready for your CRM", "Everything in Personal"],
    prices: [{ key: "redial_business_monthly", interval: "month", unitAmount: 2900 }, { key: "redial_business_annual", interval: "year", unitAmount: 29000 }],
  },
  {
    id: "redial_team", kind: "plan", line: "redial", meter: "redial", minutes: 1000, name: "Redial Team", tagline: "Five lines for a growing team.",
    features: ["5 lines sharing 1,000 AI minutes a month", "Everything in Business", "Priority support"],
    prices: [{ key: "redial_team_monthly", interval: "month", unitAmount: 6900 }, { key: "redial_team_annual", interval: "year", unitAmount: 69000 }],
  },
  {
    id: "redial_business_pro", kind: "plan", line: "redial", meter: "redial", minutes: 300, echoMinutes: 2000, perSeat: true, name: "Redial Business + Echo Pro", tagline: "Every call screened, every meeting recorded.",
    features: ["Everything in Redial Business, per line", "Echo Pro: 2,000 transcription minutes a month per line", "Branded PDF reports, Ask Echo with Claude, ChatGPT and Grok", "Save $5 a month per line"],
    prices: [{ key: "redial_bundle_monthly", interval: "month", unitAmount: 3900 }, { key: "redial_bundle_annual", interval: "year", unitAmount: 39000 }],
  },
  {
    id: "redial_home_phone", kind: "plan", line: "redial", meter: "redial", minutes: 100, phones: 4, name: "Redial Home Phone", tagline: "A home phone that screens its own calls.",
    features: ["A local number, or bring your own", "Unlimited calling in the US and Canada", "Up to 4 cordless or desk phones, plus the Redial app", "100 AI screening minutes a month", "Spam never rings, family always gets through", "Voicemail and a summary of every call", "911 with your registered address"],
    prices: [{ key: "redial_home_phone_monthly", interval: "month", unitAmount: 1500 }, { key: "redial_home_phone_annual", interval: "year", unitAmount: 15000 }],
  },
  {
    id: "redial_business_phone", kind: "plan", line: "redial", meter: "redial", minutes: 300, phones: 3, perSeat: true, name: "Redial Business Phone", tagline: "A business phone system with an AI receptionist.",
    features: ["A business number per line, or bring yours", "Unlimited calling in the US and Canada", "Up to 3 desk or Wi-Fi phones per line", "300 AI screening minutes a month per line", "Extensions and transfers through Directory", "Listen in, guide your assistant, take over", "Summaries ready for your CRM"],
    prices: [{ key: "redial_business_phone_monthly", interval: "month", unitAmount: 2500 }, { key: "redial_business_phone_annual", interval: "year", unitAmount: 25000 }],
  },
  {
    id: "pro", kind: "plan", name: "Pro", tagline: "For your own calls and meetings.",
    features: ["2,000 transcription minutes a month", "Unlimited history and storage", "Claude, ChatGPT and Grok in Ask Echo", "Branded PDF reports", "Claude connector"],
    prices: [
      { key: "pro_monthly", interval: "month", unitAmount: 1500 },
      { key: "pro_annual", interval: "year", unitAmount: 14400 },
    ],
  },
  {
    id: "business", kind: "plan", name: "Business", tagline: "For teams that share recordings.", perSeat: true,
    features: ["Everything in Pro, per seat", "Shared Business workspace", "Admins and member roles", "The more seats, the lower the price per seat", "Priority support"],
    prices: [
      { key: "business_monthly", interval: "month", tiers: [{ upTo: 5, unitAmount: 2000 }, { upTo: 20, unitAmount: 1700 }, { upTo: null, unitAmount: 1400 }] },
      { key: "business_annual", interval: "year", tiers: [{ upTo: 5, unitAmount: 20000 }, { upTo: 20, unitAmount: 17000 }, { upTo: null, unitAmount: 14000 }] },
    ],
  },
  { id: "api", kind: "bolt_on", active: false, name: "API & webhooks", tagline: "Pipe recordings, transcripts and summaries into your platform.", prices: [{ key: "bolt_api_monthly", interval: "month", unitAmount: 1900 }] },
  { id: "crm", kind: "bolt_on", active: false, name: "CRM sync", tagline: "Summaries and action items on HubSpot, Salesforce or GoHighLevel records.", prices: [{ key: "bolt_crm_monthly", interval: "month", unitAmount: 2900 }] },
  { id: "bot", kind: "bolt_on", active: false, name: "Meeting bot", tagline: "Joins Zoom, Meet and Teams from your calendar and records for you.", prices: [{ key: "bolt_bot_monthly", interval: "month", unitAmount: 4900 }] },
  { id: "phone", kind: "bolt_on", name: "Phone line", tagline: "A number that records and transcribes your calls.", prices: [{ key: "bolt_phone_monthly", interval: "month", unitAmount: 1500 }] },
  { id: "whitelabel", kind: "bolt_on", active: false, name: "White-label", tagline: "Your logo, colors and domain on share pages and emails.", prices: [{ key: "bolt_whitelabel_monthly", interval: "month", unitAmount: 4900 }] },
  { id: "translate", kind: "bolt_on", active: false, name: "Translation", tagline: "Transcripts and summaries in 30+ languages.", prices: [{ key: "bolt_translate_monthly", interval: "month", unitAmount: 1000 }] },
  { id: "min500", kind: "pack", name: "500 minutes", tagline: "Extra transcription minutes. Valid for 12 months.", prices: [{ key: "pack_minutes_500", interval: null, unitAmount: 1000 }] },
  { id: "min2000", kind: "pack", name: "2,000 minutes", tagline: "Extra transcription minutes. Valid for 12 months.", prices: [{ key: "pack_minutes_2000", interval: null, unitAmount: 3500 }] },
  { id: "min5000", kind: "pack", name: "5,000 minutes", tagline: "Extra transcription minutes. Valid for 12 months.", prices: [{ key: "pack_minutes_5000", interval: null, unitAmount: 7500 }] },
  { id: "redial", kind: "bolt_on", active: false, meter: "redial", minutes: 50, name: "Redial call screening", tagline: "An AI assistant answers your Redial number, screens unknown callers and takes messages. 50 screening minutes a month.", prices: [{ key: "redial_monthly", interval: "month", unitAmount: 2900 }, { key: "redial_annual", interval: "year", unitAmount: 29000 }] },
  { id: "redial_number", kind: "bolt_on", line: "redial", meter: "redial", name: "Phone number", tagline: "A real local or toll-free number of your choice, answered by your Redial assistant.",
    features: ["Pick it yourself: area code, digits or a word", "Calls answered and screened by your assistant", "Works with the Redial app and desk phones", "$2.50 a month with any Redial plan"],
    prices: [{ key: "redial_number_monthly", interval: "month", unitAmount: 500 }, { key: "redial_number_plan_monthly", interval: "month", unitAmount: 250 }] },
  { id: "redial_min100", kind: "pack", meter: "redial", minutes: 100, name: "100 screening minutes", tagline: "Extra Redial screening minutes. Valid for 12 months.", prices: [{ key: "pack_redial_100", interval: null, unitAmount: 1500 }] },
  { id: "onboarding", kind: "service", name: "Guided onboarding", tagline: "A 60-minute session to set up workspaces, templates and the Claude connector for your team.", prices: [{ key: "svc_onboarding", interval: null, unitAmount: 29900 }] },
  { id: "templates", kind: "service", name: "Custom template pack", tagline: "Three summary templates written for your calls (sales, support, interviews…).", prices: [{ key: "svc_templates", interval: null, unitAmount: 14900 }] },
  { id: "integration", kind: "service", name: "Custom integration", tagline: "We connect Redial to the tools you already use. Scoped on a call first.", prices: [{ key: "svc_integration", interval: null, unitAmount: 150000 }] },
];

export const KIND_LABEL: Record<Kind, string> = { plan: "Plans", bolt_on: "Bolt-ons", pack: "Minute packs", service: "Services" };

// The catalog in use: the database copy once loaded, SEED_PRODUCTS until then.
let current: Product[] = SEED_PRODUCTS;
// The Redial plans on sale with one flat monthly price.
export function findPlans(list: Product[]): { plan: Product; cents: number }[] {
  return list.filter((p) => p.kind === "plan" && lineOf(p) === "redial" && p.active !== false).flatMap((plan) => {
    const cents = plan.prices.find((x) => x.interval === "month" && x.active !== false)?.unitAmount;
    return cents ? [{ plan, cents }] : [];
  });
}

export const products = () => current;
export function setCatalog(list: Product[]) {
  if (list.length) current = list;
}

export function findPrice(key: string): { product: Product; price: Price } | null {
  for (const product of current) {
    const price = product.prices.find((p) => p.key === key);
    if (price) return { product, price };
  }
  return null;
}

// Total for a quantity, applying graduated tiers.
export function amountFor(price: Price, quantity: number): number {
  if (!price.tiers) return (price.unitAmount ?? 0) * quantity;
  let total = 0;
  let from = 0;
  for (const t of price.tiers) {
    const to = t.upTo ?? Infinity;
    const n = Math.max(0, Math.min(quantity, to) - from);
    total += n * t.unitAmount;
    from = to;
    if (quantity <= to) break;
  }
  return total;
}

export const money = (cents: number, currency = "usd") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase(), minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);

export const per = (interval: Interval | null) => (interval === "month" ? "/mo" : interval === "year" ? "/yr" : "");
