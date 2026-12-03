// Public company details: legal pages, receipts, emails and the footer.
export const COMPANY = {
  name: "Qallus LLC",
  product: "Redial",
  state: "Arizona",
  email: "hello@redial.si",
  phone: "(480) 999-9906",
  phoneHref: "tel:+14809999906",
  address: "19033 S Arizona Ave #1, Chandler, AZ 85286",
  site: "https://redial.si",
};

// The logo at the top of emails (dark mark on white, so it shows in dark mode too).
export const EMAIL_LOGO = { url: "https://redial.si/email/redial-logo.png", width: 147, height: 36 };

// Redial's social pages. Set each URL once the page exists: it then shows in
// the website footer and in the Organization data search engines read
// (lib/seo.ts). Leave null to hide it.
export const SOCIAL: Record<"facebook" | "linkedin" | "instagram" | "x" | "youtube" | "tiktok" | "pinterest", string | null> = {
  facebook: null,
  linkedin: null,
  instagram: null,
  x: null,
  youtube: null,
  tiktok: null,
  pinterest: null,
};
