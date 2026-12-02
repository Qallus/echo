import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { LandingPage } from "@/components/marketing/landing-page";
import { AD_LANDINGS, LANDINGS, type Landing } from "@/lib/marketing/landing";

// /lp/<slug>: ad landing pages (ChatGPT, Google, Meta campaigns). The page
// keeps the ad's UTM tags for attribution (site analytics reads them), and
// isn't indexed so it doesn't compete with the main pages in search.
export const dynamicParams = false;
export function generateStaticParams() {
  return AD_LANDINGS.map((a) => ({ slug: a.slug }));
}

function find(slug: string) {
  const ad = AD_LANDINGS.find((a) => a.slug === slug);
  if (!ad) return null;
  const [kind, base] = ad.base.split("/") as [Landing["kind"], string];
  const page = LANDINGS.find((l) => l.kind === kind && l.slug === base);
  return page ? { ad, page } : null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const f = find((await params).slug);
  if (!f) return {};
  return { title: `${f.ad.headline} · Redial`, description: f.page.metaDescription, robots: { index: false, follow: true } };
}

export default async function AdLandingPage({ params }: { params: Promise<{ slug: string }> }) {
  const f = find((await params).slug);
  if (!f) notFound();
  const signup = `/signup${f.page.business ? "?type=business&" : "?"}source=lp-${f.ad.slug}${f.ad.promo ? `&promo=${encodeURIComponent(f.ad.promo)}` : ""}`;
  return <LandingPage page={f.page} ad={{ signup }} headline={f.ad.headline} lead={f.ad.lead} />;
}
