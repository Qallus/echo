import { findPlans, type Product } from "@/lib/billing/catalog";
import { COMPANY, SOCIAL } from "@/lib/company";
import { AGENT_LANDINGS, agentLandingPath } from "@/lib/marketing/agent-landings";
import { LANDINGS, landingPath } from "@/lib/marketing/landing";

// What search engines and AI assistants read about Redial: the public pages
// for the sitemap and llms.txt, and the structured data (JSON-LD) on every
// public page. Keep PUBLIC_PAGES in step with the marketing pages.

export const SITE = COMPANY.site;

export type PublicPage = { path: string; title: string; summary: string; priority: number; change: "daily" | "weekly" | "monthly" | "yearly" };

export const PUBLIC_PAGES: PublicPage[] = [
  { path: "/", title: "Redial", summary: "An AI phone assistant that answers, screens and records your calls, with Echo transcripts and summaries built in.", priority: 1, change: "weekly" },
  { path: "/pricing", title: "Pricing", summary: "Plans for Redial call screening (from free) and Echo recordings, with minute packs.", priority: 0.9, change: "weekly" },
  { path: "/redial/business", title: "Redial for business", summary: "An AI receptionist for small businesses: answers every call, screens, takes messages and puts important calls through.", priority: 0.9, change: "monthly" },
  { path: "/protect", title: "Fraud protection", summary: "Caller verification, a family code word and scam-call blocking, included in every plan.", priority: 0.8, change: "monthly" },
  { path: "/business-phone", title: "Business phone service", summary: "Business phone numbers and desk phones with the Redial assistant built in.", priority: 0.8, change: "monthly" },
  { path: "/home-phone", title: "Home phone service", summary: "A home phone line that screens out robocalls and scams.", priority: 0.7, change: "monthly" },
  { path: "/numbers", title: "Phone numbers", summary: "Choose a local or toll-free number, or keep yours by porting it.", priority: 0.7, change: "monthly" },
  { path: "/phones", title: "Shop phones", summary: "Desk and cordless phones that work with Redial out of the box.", priority: 0.6, change: "monthly" },
  { path: "/compatibility", title: "Phones that work", summary: "Which phones and carriers work with Redial, and how call forwarding is set up.", priority: 0.6, change: "monthly" },
  { path: "/recording-studio", title: "Recording Studio", summary: "Record greetings and hold messages with AI voices or your own.", priority: 0.6, change: "monthly" },
  { path: "/live-agents", title: "Live Agents", summary: "Hire a vetted human receptionist to take calls when you want a person on the line.", priority: 0.7, change: "daily" },
  { path: "/live-agents/how-it-works", title: "How Live Agents work", summary: "How hiring, scheduling and paying a Live Agent works.", priority: 0.5, change: "monthly" },
  { path: "/become-a-live-agent", title: "Become a Live Agent", summary: "Answer calls for businesses from home and set your own rate.", priority: 0.5, change: "monthly" },
  { path: "/faq", title: "Questions and answers", summary: "Answers about setup, call forwarding, plans, privacy and recordings.", priority: 0.7, change: "monthly" },
  { path: "/partners", title: "Partners and careers", summary: "Reseller, affiliate and influencer programs, and jobs at Redial.", priority: 0.5, change: "monthly" },
  { path: "/developers", title: "Developers", summary: "Connect Redial to other apps with the MCP connector or the REST API.", priority: 0.5, change: "monthly" },
  { path: "/contact", title: "Contact", summary: "Reach the Redial team by phone, email or form.", priority: 0.5, change: "yearly" },
  { path: "/book", title: "Book a demo", summary: "Schedule a call with the Redial team.", priority: 0.5, change: "monthly" },
  { path: "/signup", title: "Create an account", summary: "Start free with Redial.", priority: 0.6, change: "yearly" },
  { path: "/features", title: "Features", summary: "Everything Redial does, by feature and by industry.", priority: 0.8, change: "monthly" },
  { path: "/industries", title: "Industries", summary: "How Redial answers for home services, real estate, automotive, professional services, venues and more.", priority: 0.7, change: "monthly" },
  ...LANDINGS.map((l): PublicPage => ({ path: landingPath(l), title: l.name, summary: l.metaDescription, priority: l.kind === "compare" ? 0.6 : 0.7, change: "monthly" })),
  ...AGENT_LANDINGS.map((p): PublicPage => ({ path: agentLandingPath(p), title: p.name, summary: p.metaDescription, priority: 0.5, change: "monthly" })),
  { path: "/trust", title: "Trust", summary: "How Redial keeps calls and data safe, and what it doesn't offer yet.", priority: 0.6, change: "monthly" },
  { path: "/integrations", title: "Integrations", summary: "What Redial connects to: phones, Claude, ChatGPT, a REST API and webhooks.", priority: 0.6, change: "monthly" },
  { path: "/privacy", title: "Privacy policy", summary: "How Redial handles your data.", priority: 0.3, change: "yearly" },
  { path: "/delete-account", title: "Delete your account", summary: "How to delete your Redial account and data, and what's kept.", priority: 0.2, change: "yearly" },
  { path: "/terms", title: "Terms of service", summary: "The terms for using Redial.", priority: 0.3, change: "yearly" },
];

const sameAs = Object.values(SOCIAL).filter((u): u is string => Boolean(u));

const ORG_ID = `${SITE}/#organization`;

// Organization and website, on every public page.
export function siteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": ["Organization", "LocalBusiness"],
        "@id": ORG_ID,
        image: `${SITE}/icons/icon-512.png`,
        name: COMPANY.product,
        legalName: COMPANY.name,
        url: SITE,
        logo: `${SITE}/icons/icon-512.png`,
        email: COMPANY.email,
        telephone: "+1-480-999-9906",
        address: { "@type": "PostalAddress", streetAddress: "19033 S Arizona Ave #1", addressLocality: "Chandler", addressRegion: "AZ", postalCode: "85286", addressCountry: "US" },
        areaServed: "US",
        ...(sameAs.length ? { sameAs } : {}),
        contactPoint: [{ "@type": "ContactPoint", contactType: "customer support", telephone: "+1-480-999-9906", email: COMPANY.email, areaServed: "US", availableLanguage: ["English"] }],
      },
      { "@type": "WebSite", "@id": `${SITE}/#website`, url: SITE, name: COMPANY.product, publisher: { "@id": ORG_ID }, inLanguage: "en-US" },
    ],
  };
}

// The product itself, on the homepage and pricing, with the monthly plan
// prices customers see (from the store catalog, so they can't drift).
export function appJsonLd(catalog: Product[]) {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Redial",
    applicationCategory: "BusinessApplication",
    applicationSubCategory: "AI phone assistant",
    operatingSystem: "Web, Android, iOS",
    url: SITE,
    description: "An AI phone assistant that answers, screens and records your calls. Echo turns every call and meeting into transcripts, summaries and action items.",
    publisher: { "@id": ORG_ID },
    offers: [
      { "@type": "Offer", name: "Redial Free", price: "0", priceCurrency: "USD", url: `${SITE}/pricing` },
      ...findPlans(catalog).map(({ plan, cents }) => ({
        "@type": "Offer", name: plan.name, description: plan.tagline, price: (cents / 100).toFixed(2), priceCurrency: "USD", url: `${SITE}/pricing`,
        priceSpecification: {
          "@type": "UnitPriceSpecification", price: (cents / 100).toFixed(2), priceCurrency: "USD", billingDuration: "P1M",
          unitText: plan.perSeat ? "line per month" : "month",
        },
      })),
    ],
    featureList: ["AI call screening", "Call recording and transcription", "Call summaries and action items", "Scam and fraud protection", "Call tree (IVR)", "Business texting", "Live call takeover and transfer"],
  };
}

// Breadcrumbs for a page one level down: Home › <name>.
export function breadcrumbJsonLd(path: string, name: string) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE },
      { "@type": "ListItem", position: 2, name, item: `${SITE}${path}` },
    ],
  };
}

/** Safe to put inside a <script type="application/ld+json">. */
export const ldJson = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");
