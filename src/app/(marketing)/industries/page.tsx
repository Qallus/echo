import Link from "next/link";
import { ArrowRight, Stethoscope } from "lucide-react";
import { Button } from "@/components/ui/button";
import { JsonLd } from "@/components/marketing/json-ld";
import { NAV_INDUSTRIES } from "@/components/marketing/nav-links";
import { INDUSTRY_GROUPS, LANDINGS, industryAnchor, landingPath } from "@/lib/marketing/landing";
import { breadcrumbJsonLd } from "@/lib/seo";

export const metadata = {
  title: "Industries · An AI receptionist for your kind of business · Redial",
  description: "How Redial answers for home services, real estate, automotive, insurance, law firms, venues and more. Find your industry and see what your assistant does.",
  alternates: { canonical: "/industries" },
};

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  ...Object.fromEntries(NAV_INDUSTRIES.map((g) => [g.group, g.icon])),
  Medical: Stethoscope,
};

// /industries: every industry page (/for/*), by group. The Industries menu's
// "See all industries" and each group's "View more" land here.
export default function IndustriesPage() {
  const groups = INDUSTRY_GROUPS.map((name) => ({ name, pages: LANDINGS.filter((l) => l.kind === "industry" && l.group === name) })).filter((g) => g.pages.length);
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
      <JsonLd data={breadcrumbJsonLd("/industries", "Industries")} />
      <p className="text-sm font-medium text-muted-foreground">Industries</p>
      <h1 className="mt-2 max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">An assistant that knows your kind of business.</h1>
      <p className="mt-4 max-w-2xl text-lg text-muted-foreground">Pick your industry to see what your assistant asks callers, which calls ring straight through, and how the rest are handled.</p>
      <nav aria-label="Industry groups" className="mt-8 flex flex-wrap gap-2">
        {groups.map((g) => {
          const Icon = ICONS[g.name];
          return (
            <a key={g.name} href={`#${industryAnchor(g.name)}`} className="flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm hover:bg-muted">
              {Icon && <Icon className="size-4 text-muted-foreground" />}{g.name}
            </a>
          );
        })}
      </nav>

      {groups.map((g) => {
        const Icon = ICONS[g.name];
        return (
          <section key={g.name} id={industryAnchor(g.name)} className="mt-14 scroll-mt-24">
            <h2 className="flex items-center gap-2.5 text-2xl font-semibold tracking-tight">{Icon && <Icon className="size-6 text-muted-foreground" />}{g.name}</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {g.pages.map((l) => (
                <Link key={l.slug} href={landingPath(l)} className="group rounded-2xl border p-6 transition hover:bg-muted/50">
                  <p className="flex items-center justify-between gap-2 font-semibold">{l.name}<ArrowRight className="size-4 shrink-0 transition group-hover:translate-x-0.5" /></p>
                  <p className="mt-1 text-sm text-muted-foreground">{l.metaDescription}</p>
                </Link>
              ))}
            </div>
          </section>
        );
      })}

      <section className="mt-20 rounded-2xl bg-muted/60 p-8 sm:p-10">
        <h2 className="text-2xl font-semibold tracking-tight">Don&apos;t see your industry?</h2>
        <p className="mt-2 max-w-2xl text-muted-foreground">Your assistant learns your hours, services and who matters most, whatever you do. Set it up in a few minutes, or tell us about your business.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button size="lg" nativeButton={false} render={<Link href="/signup?type=business" />}>Set up your business line <ArrowRight /></Button>
          <Button size="lg" variant="outline" nativeButton={false} render={<Link href="/contact" />}>Talk to us</Button>
        </div>
      </section>
    </div>
  );
}
