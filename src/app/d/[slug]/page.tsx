import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { LeadForm } from "./lead-form";

// A design's public landing page: the picture, a headline, a few words and a
// form. Only live pages show; each visit is counted once per request.

type Page = { headline: string; body: string | null; cta: string; image_url: string };
const SLUG = /^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/;

const open = cache(async (slug: string): Promise<Page | null> => {
  if (!SLUG.test(slug)) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc("creative_page_open", { p_slug: slug });
  return ((data as Page[] | null) ?? [])[0] ?? null;
});

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const page = await open((await params).slug);
  if (!page) return { title: "Page not found", robots: { index: false } };
  return {
    title: page.headline, description: page.body?.slice(0, 160) ?? undefined, robots: { index: false },
    openGraph: { title: page.headline, description: page.body?.slice(0, 160) ?? undefined, images: [page.image_url] },
    twitter: { card: "summary_large_image", images: [page.image_url] },
  };
}

export default async function DesignPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = await open(slug);
  if (!page) notFound();
  return (
    <main className="min-h-dvh bg-muted/40">
      <div className="mx-auto grid max-w-5xl gap-8 px-4 py-8 md:grid-cols-2 md:items-center md:py-16">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={page.image_url} alt={page.headline} className="mx-auto max-h-[75dvh] w-auto max-w-full rounded-2xl shadow-lg" />
        <div className="space-y-5">
          <h1 className="text-3xl font-bold tracking-tight text-balance md:text-4xl">{page.headline}</h1>
          {page.body && <p className="whitespace-pre-line text-lg text-muted-foreground">{page.body}</p>}
          <LeadForm slug={slug} cta={page.cta} />
        </div>
      </div>
    </main>
  );
}
