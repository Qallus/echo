// Lead Gen: find businesses by the software their website uses. Shared by the
// server (lib/lead-gen/*) and the pages (components/lead-gen/*).

export type Fingerprint = {
  id: string; slug: string; name: string; category: FingerprintCategory; patterns: string[]; active: boolean; built_in: boolean;
};

export const FINGERPRINT_CATEGORIES = [
  { id: "events", label: "Events and venues" },
  { id: "booking", label: "Bookings and tours" },
  { id: "appointments", label: "Appointments" },
  { id: "restaurant", label: "Restaurants" },
  { id: "crm", label: "CRM and marketing" },
  { id: "payments", label: "Payments" },
  { id: "website", label: "Website platforms" },
  { id: "other", label: "Other" },
] as const;
export type FingerprintCategory = (typeof FINGERPRINT_CATEGORIES)[number]["id"];

export type LeadGenSearch = {
  id: string; name: string; terms: string[]; categories: string[]; business_names: string[]; urls: string[];
  city: string | null; state: string | null; zip: string | null; radius_miles: number | null;
  software: string[]; pages: number; min_rating: number | null; min_reviews: number | null; require_website: boolean; notes: string | null;
  status: "draft" | "searching" | "checking" | "done" | "error"; last_error: string | null; last_run_at: string | null;
  found: number; matched: number; created_at: string; updated_at: string;
};

export type SearchInput = Pick<LeadGenSearch, "name" | "terms" | "categories" | "business_names" | "urls" | "city" | "state" | "zip"
  | "radius_miles" | "software" | "pages" | "min_rating" | "min_reviews" | "require_website" | "notes">;

export type Evidence = { slug: string; page: string; match: string };

export const RESULT_STATUSES = [
  { id: "new", label: "New", tone: "bg-sky-500/15 text-sky-700 dark:text-sky-300" },
  { id: "reviewed", label: "Reviewed", tone: "bg-muted text-foreground" },
  { id: "contacted", label: "Contacted", tone: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  { id: "lead", label: "In Leads", tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  { id: "in_pipeline", label: "In pipeline", tone: "bg-violet-500/15 text-violet-700 dark:text-violet-300" },
  { id: "archived", label: "Archived", tone: "bg-muted text-muted-foreground" },
] as const;
export type ResultStatus = (typeof RESULT_STATUSES)[number]["id"];

export const SITE_STATUSES = {
  pending: "Not checked yet", checked: "Checked", no_site: "No website", unreachable: "Site didn't load", blocked: "Site not allowed",
} as const;
export type SiteStatus = keyof typeof SITE_STATUSES;

export type LeadGenResult = {
  id: string; search_id: string | null; place_id: string | null; name: string; website: string | null;
  phone: string | null; phone_e164: string | null; email: string | null;
  address: string | null; city: string | null; state: string | null; zip: string | null; category: string | null;
  rating: number | null; reviews: number | null; latitude: number | null; longitude: number | null;
  /** What it uses that counts as a match; `platforms` is what the site is built on (WordPress, Wix…). */
  software: string[]; platforms: string[]; evidence: Evidence[]; site_status: SiteStatus; checked_at: string | null;
  status: ResultStatus; contact_id: string | null; notes: string | null; follow_up_at: string | null;
  created_at: string; updated_at: string;
  /** The carrier lookup for its phone number, if one has been run (Prospects → Look up). */
  lookup?: { line_type: string | null; carrier_name: string | null; caller_name: string | null } | null;
};

export type ResultPatch = Partial<Pick<LeadGenResult, "name" | "website" | "phone" | "email" | "address" | "city" | "state" | "zip" | "category" | "notes">>;

// Ideas for the search form.
export const TERM_IDEAS = ["Event venue", "Wedding venue", "Banquet hall", "Private dining", "Rooftop bar", "Brewery", "Winery", "Escape room",
  "Hair salon", "Med spa", "Day spa", "Barbershop", "Yoga studio", "Pilates studio", "Tour company", "Party rentals"];
