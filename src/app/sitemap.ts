import type { MetadataRoute } from "next";
import { PUBLIC_PAGES, SITE } from "@/lib/seo";

// redial.si/sitemap.xml: every public page, for Google and Bing.
export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return PUBLIC_PAGES.map((p) => ({ url: `${SITE}${p.path === "/" ? "" : p.path}`, lastModified: now, changeFrequency: p.change, priority: p.priority }));
}
