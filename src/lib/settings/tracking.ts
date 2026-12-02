// Tracking tags for the public pages (platform_settings "tracking_tags"),
// set in Admin -> Settings -> Tracking tags. Every ID is checked against its
// network's format before it's saved and again when it's read, because the
// IDs go into scripts on the page. Tags load only after a visitor accepts
// cookies (components/analytics/consent-tags.tsx).

export const CONVERSIONS = ["signup", "checkout", "booking", "lead", "call"] as const;
export type Conversion = (typeof CONVERSIONS)[number];

export type TrackingTags = {
  ga4: string; gtm: string; googleAds: string; adsLabels: Record<Conversion, string>;
  metaPixel: string; linkedin: string; tiktok: string; x: string; pinterest: string; microsoft: string;
};

export const EMPTY_TAGS: TrackingTags = {
  ga4: "", gtm: "", googleAds: "", adsLabels: { signup: "", checkout: "", booking: "", lead: "", call: "" },
  metaPixel: "", linkedin: "", tiktok: "", x: "", pinterest: "", microsoft: "",
};

type IdKey = Exclude<keyof TrackingTags, "adsLabels">;

// Name, format, example and where to find it, for the admin form and checks.
export const TAG_FIELDS: { key: IdKey; label: string; group: "analytics" | "ads"; pattern: RegExp; example: string; where: string }[] = [
  { key: "ga4", label: "Google Analytics 4 measurement ID", group: "analytics", pattern: /^G-[A-Z0-9]{4,15}$/, example: "G-AB12CD34EF", where: "Google Analytics → Admin → Data streams → your web stream." },
  { key: "gtm", label: "Google Tag Manager container ID", group: "analytics", pattern: /^GTM-[A-Z0-9]{4,12}$/, example: "GTM-ABC1234", where: "Tag Manager → the container's ID at the top. Optional; tags added inside GTM load with Analytics consent." },
  { key: "googleAds", label: "Google Ads tag ID", group: "ads", pattern: /^AW-\d{6,15}$/, example: "AW-123456789", where: "Google Ads → Goals → Conversions → a conversion → Tag setup." },
  { key: "metaPixel", label: "Meta (Facebook and Instagram) Pixel ID", group: "ads", pattern: /^\d{10,20}$/, example: "123456789012345", where: "Meta Events Manager → Data sources → your pixel." },
  { key: "linkedin", label: "LinkedIn Insight Tag partner ID", group: "ads", pattern: /^\d{4,12}$/, example: "1234567", where: "LinkedIn Campaign Manager → Analyze → Insight Tag." },
  { key: "tiktok", label: "TikTok Pixel ID", group: "ads", pattern: /^[A-Z0-9]{10,30}$/, example: "C1AB2CD3EF4GH5IJ6KL7", where: "TikTok Ads Manager → Tools → Events → Web events." },
  { key: "x", label: "X (Twitter) Pixel ID", group: "ads", pattern: /^[a-z0-9]{4,12}$/, example: "o1ab2", where: "X Ads → Tools → Events manager." },
  { key: "pinterest", label: "Pinterest Tag ID", group: "ads", pattern: /^\d{10,16}$/, example: "2612345678901", where: "Pinterest Ads → Conversions → Tag manager." },
  { key: "microsoft", label: "Microsoft Ads UET tag ID", group: "ads", pattern: /^\d{5,12}$/, example: "12345678", where: "Microsoft Advertising → Tools → UET tag." },
];

export const LABEL_PATTERN = /^[A-Za-z0-9_-]{4,40}$/;
export const CONVERSION_LABEL: Record<Conversion, string> = {
  signup: "Account created", checkout: "Checkout started", booking: "Demo or meeting booked", lead: "Contact, partner or waitlist form", call: "Tapped a phone number",
};

/** Keeps only well-formed IDs; anything else becomes "". */
export function readTags(value: unknown): TrackingTags {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const out: TrackingTags = { ...EMPTY_TAGS, adsLabels: { ...EMPTY_TAGS.adsLabels } };
  for (const f of TAG_FIELDS) {
    const s = typeof v[f.key] === "string" ? (v[f.key] as string).trim() : "";
    out[f.key] = f.pattern.test(s) ? s : "";
  }
  const labels = (v.adsLabels && typeof v.adsLabels === "object" ? v.adsLabels : {}) as Record<string, unknown>;
  for (const c of CONVERSIONS) {
    const s = typeof labels[c] === "string" ? (labels[c] as string).trim() : "";
    out.adsLabels[c] = LABEL_PATTERN.test(s) ? s : "";
  }
  return out;
}

export const anyTag = (t: TrackingTags) => TAG_FIELDS.some((f) => t[f.key]);
