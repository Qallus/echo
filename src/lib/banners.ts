// Announcement bars above the public site's navigation (table site_banners).
// Shared by the bar, the Admin editor and the MCP resource.

export type SiteBanner = {
  id: string;
  message: string;
  link_text: string | null;
  link_url: string | null;
  bg_color: string;
  text_color: string;
  pages: string[];
  starts_at: string | null;
  ends_at: string | null;
  active: boolean;
  dismissible: boolean;
  updated_at: string;
};

export const BANNER_COLUMNS = "id, message, link_text, link_url, bg_color, text_color, pages, starts_at, ends_at, active, dismissible, updated_at";

// Shows on this page? No pages = every public page; "/" alone = the homepage;
// any other entry matches that page and everything under it.
export function bannerOnPage(b: Pick<SiteBanner, "pages">, path: string) {
  if (!b.pages.length) return true;
  return b.pages.some((p) => (p === "/" ? path === "/" : path === p || path.startsWith(`${p.replace(/\/$/, "")}/`)));
}

// Live now: on, and inside its schedule.
export function bannerLive(b: Pick<SiteBanner, "active" | "starts_at" | "ends_at">, now = Date.now()) {
  return b.active && (!b.starts_at || Date.parse(b.starts_at) <= now) && (!b.ends_at || Date.parse(b.ends_at) > now);
}

// A dismissal hides this version only: editing the banner shows it again.
// Closed banners are kept in a cookie so the server leaves them out.
export const BANNER_COOKIE = "banners_closed";
export const bannerDismissKey = (b: Pick<SiteBanner, "id" | "updated_at">) => `${b.id}.${Date.parse(b.updated_at)}`;
export const readClosed = (cookie: string | undefined) => (cookie ?? "").split(",").filter(Boolean).slice(-20);

// Pages typed one per line or comma separated, cleaned to "/path" form.
export function parsePages(text: string): string[] {
  return [...new Set(text.split(/[\n,]+/).map((p) => p.trim()).filter(Boolean).map((p) => (p.startsWith("/") ? p : `/${p}`)))].slice(0, 30);
}
