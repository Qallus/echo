import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { JsonLd } from "@/components/marketing/json-ld";
import { LANDINGS, landingPath, type Landing } from "@/lib/marketing/landing";
import { breadcrumbJsonLd } from "@/lib/seo";

export const metadata = {
  title: "Features · AI call screening, receptionist and more · Redial",
  description: "Everything Redial does: AI receptionist, call screening, scam protection, call trees, recording and transcripts, and business texting, by feature and industry.",
  alternates: { canonical: "/features" },
};

const GROUPS: { kind: Landing["kind"]; title: string; intro: string }[] = [
  { kind: "feature", title: "Features", intro: "What Redial does on every call." },
  { kind: "industry", title: "By industry", intro: "How businesses like yours use Redial." },
  { kind: "compare", title: "Comparing options", intro: "When Redial fits, and when another tool might." },
];

// /features: the hub for the feature, industry and comparison pages.
export default function FeaturesPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
      <JsonLd data={breadcrumbJsonLd("/features", "Features")} />
      <p className="text-sm font-medium text-muted-foreground">Features</p>
      <h1 className="mt-2 max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">An AI assistant on your phone line, and everything around it.</h1>
      <p className="mt-4 max-w-2xl text-lg text-muted-foreground">Answering, screening, scam protection, phone menus, recordings and texts, in one place, starting free.</p>
      {GROUPS.map((g) => (
        <section key={g.kind} className="mt-14">
          <h2 className="text-2xl font-semibold tracking-tight">{g.title}</h2>
          <p className="mt-1 text-muted-foreground">{g.intro}</p>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {LANDINGS.filter((l) => l.kind === g.kind).map((l) => (
              <Link key={l.slug} href={landingPath(l)} className="group rounded-2xl border p-6 transition hover:bg-muted/50">
                <h3 className="flex items-center justify-between gap-2 font-semibold">{l.name}<ArrowRight className="size-4 shrink-0 transition group-hover:translate-x-0.5" /></h3>
                <p className="mt-1 text-sm text-muted-foreground">{l.metaDescription}</p>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
