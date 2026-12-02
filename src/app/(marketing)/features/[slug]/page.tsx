import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { LandingPage } from "@/components/marketing/landing-page";
import { LANDINGS, landing, landingPath } from "@/lib/marketing/landing";

// /features/<slug>: content in lib/marketing/landing.ts.
export const dynamicParams = false;
export function generateStaticParams() {
  return LANDINGS.filter((l) => l.kind === "feature").map((l) => ({ slug: l.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const page = landing("feature", (await params).slug);
  if (!page) return {};
  return { title: page.metaTitle, description: page.metaDescription, alternates: { canonical: landingPath(page) } };
}

export default async function FeaturePage({ params }: { params: Promise<{ slug: string }> }) {
  const page = landing("feature", (await params).slug);
  if (!page) notFound();
  return <LandingPage page={page} />;
}
