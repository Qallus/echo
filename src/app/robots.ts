import type { MetadataRoute } from "next";
import { SITE } from "@/lib/seo";

// redial.si/robots.txt: the public site is open to search engines and AI
// assistants; the dashboards, admin, API and one-off links are not. Rules match
// the start of an address, so "/home" alone would also block /home-phone.
const PRIVATE = [
  "/admin", "/api/", "/auth/", "/oauth/", "/home$", "/home?", "/home/", "/calls", "/sms", "/email", "/ask", "/studio", "/recordings", "/library", "/settings",
  "/billing", "/team", "/setup", "/cart", "/checkout", "/s/", "/l/", "/invite", "/unsubscribe", "/reset-password", "/forgot-password", "/suspended",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: PRIVATE }],
    sitemap: `${SITE}/sitemap.xml`,
    host: SITE,
  };
}
