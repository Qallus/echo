import Link from "next/link";
import {
  ArrowRight, Ban, Bell, Bot, Briefcase, Building2, CalendarClock, Check, CircleCheck, CircleDollarSign, Clock, FileText, Hammer, Headset, House, KeyRound,
  Lock, MessageSquare, Mic, PhoneForwarded, PhoneMissed, Scale, Search, ShieldCheck, Sparkles, UsersRound, Workflow, type LucideIcon,
} from "lucide-react";
import { Named } from "@/components/marketing/agent-name";
import { FinalCta } from "@/components/marketing/home/final-cta";
import { LandingDemo } from "@/components/marketing/landing-demo";
import { BoltOn } from "@/components/marketing/bolt-on";
import { JsonLd } from "@/components/marketing/json-ld";
import { Button } from "@/components/ui/button";
import { LIVE_AGENT_BILLING, PRICES_CHECKED } from "@/lib/marketing/comparisons";
import { LANDINGS, landingPath, type Landing, type LandingIcon } from "@/lib/marketing/landing";
import { breadcrumbJsonLd, SITE } from "@/lib/seo";

// One layout for the feature, industry and comparison pages (and the ad
// pages, with `ad`): hero, the problem, what Redial does, a side by
// side comparison, how it fits with what you have, how to start, questions, related pages and a final call to action.

const ICONS: Record<LandingIcon, LucideIcon> = {
  bot: Bot, shield: ShieldCheck, "phone-forward": PhoneForwarded, "phone-missed": PhoneMissed, clock: Clock, file: FileText, calendar: CalendarClock,
  users: UsersRound, message: MessageSquare, workflow: Workflow, mic: Mic, search: Search, lock: Lock, ban: Ban, key: KeyRound, bell: Bell, home: House,
  hammer: Hammer, scale: Scale, building: Building2, briefcase: Briefcase, headset: Headset, sparkles: Sparkles, dollar: CircleDollarSign, check: CircleCheck,
};

const plain = (s: string) => s.replace(/\{agent\}/g, "Redial's assistant");
const titleOf = (path: string) => LANDINGS.find((l) => landingPath(l) === path)?.name;
const RELATED_NAMES: Record<string, string> = {
  "/redial/business": "Redial for business", "/protect": "Fraud protection", "/home-phone": "Home phone", "/business-phone": "Business phone",
  "/pricing": "Pricing", "/pricing?product=echo": "Echo plans", "/recording-studio": "Recording Studio", "/numbers": "Phone numbers",
  "/live-agents": "Live Agents", "/developers": "Developers", "/faq": "Questions and answers",
};

export function LandingPage({ page, ad, headline, lead }: { page: Landing; ad?: { signup: string }; headline?: string; lead?: string }) {
  const signup = ad?.signup ?? (page.business ? "/signup?type=business" : "/signup");
  const path = landingPath(page);
  return (
    <>
      {!ad && <JsonLd data={breadcrumbJsonLd(path, page.name)} />}
      <JsonLd data={{ "@context": "https://schema.org", "@type": "FAQPage", url: `${SITE}${path}`, mainEntity: page.faq.map((f) => ({ "@type": "Question", name: plain(f.q), acceptedAnswer: { "@type": "Answer", text: plain(f.a) } })) }} />

      <section className="mx-auto grid w-full max-w-6xl items-center gap-12 px-4 pt-16 pb-12 sm:px-6 sm:pt-24 lg:grid-cols-[minmax(0,1fr)_22rem] lg:py-14">
        <div>
        <p className="text-sm font-medium text-muted-foreground">{page.eyebrow}</p>
        <h1 className="mt-3 max-w-4xl text-4xl font-semibold tracking-tight text-balance sm:text-6xl lg:text-5xl xl:text-6xl"><Named text={headline ?? page.title} /></h1>
        <p className="mt-5 max-w-2xl text-lg text-muted-foreground"><Named text={lead ?? page.lead} /></p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button size="lg" nativeButton={false} render={<Link href={signup} />}>{page.business ? "Set up your business line" : "Start free"} <ArrowRight /></Button>
          {!ad && <Button size="lg" variant="outline" nativeButton={false} render={<Link href="/pricing" />}>See pricing</Button>}
          {ad && <Button size="lg" variant="outline" nativeButton={false} render={<Link href="/book" />}>Book a demo</Button>}
        </div>
        <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          {[page.kind === "feature" ? "Start free" : "Works with your phones", "Keep your number", "Set up in about five minutes"].map((t) => <span key={t} className="inline-flex items-center gap-1.5"><Check className="size-4" /> {t}</span>)}
        </p>
        </div>
        <LandingDemo kind={page.kind} slug={page.slug} name={page.name} scenes={page.scenes} />
      </section>

      <section className="border-t">
        <div className="mx-auto grid w-full max-w-6xl gap-4 px-4 py-16 sm:px-6 md:grid-cols-3">
          {page.pains.map((p) => <Card key={p.title} {...p} muted heading="h2" />)}
        </div>
      </section>

      <section className="border-t bg-muted/30">
        <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
          <h2 className="max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl"><Named text={page.helpsTitle} /></h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {page.helps.map((p) => <Card key={p.title} {...p} heading="h3" />)}
          </div>
        </div>
      </section>

      {page.versus && <Versus {...page.versus} />}

      <BoltOn />

      <section className="border-t">
        <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Up and running in three steps</h2>
          <ol className="mt-10 grid gap-4 md:grid-cols-3">
            {page.steps.map((s, i) => (
              <li key={s.title} className="rounded-2xl border p-6">
                <span className="grid size-8 place-items-center rounded-full bg-foreground text-sm font-semibold text-background">{i + 1}</span>
                <h3 className="mt-4 font-semibold"><Named text={s.title} /></h3>
                <p className="mt-1 text-sm text-muted-foreground"><Named text={s.desc} /></p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="border-t bg-muted/30">
        <div className="mx-auto w-full max-w-3xl px-4 py-20 sm:px-6">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Questions</h2>
          <div className="mt-8 divide-y rounded-2xl border bg-background">
            {page.faq.map((f) => (
              <details key={f.q} className="group p-5">
                <summary className="cursor-pointer list-none font-medium marker:hidden"><Named text={f.q} /></summary>
                <p className="mt-2 text-sm text-muted-foreground"><Named text={f.a} /></p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {!ad && (
        <section className="border-t">
          <nav aria-label="Related" className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
            <h2 className="text-sm font-medium text-muted-foreground">Related</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {page.related.map((href) => (
                <Link key={href} href={href} className="rounded-full border px-4 py-2 text-sm hover:bg-muted">{titleOf(href) ?? RELATED_NAMES[href] ?? href}</Link>
              ))}
              <Link href="/features" className="rounded-full border px-4 py-2 text-sm hover:bg-muted">All features</Link>
            </div>
          </nav>
        </section>
      )}

      <FinalCta title={page.cta.title} sub={page.cta.sub} business={page.business} />
    </>
  );
}

function Card({ icon, title, desc, muted, heading: H }: { icon: LandingIcon; title: string; desc: string; muted?: boolean; heading: "h2" | "h3" }) {
  const Icon = ICONS[icon];
  return (
    <div className={muted ? "rounded-2xl border bg-muted/30 p-6" : "rounded-2xl border bg-background p-6"}>
      <Icon className="size-5" />
      <H className="mt-4 font-semibold"><Named text={title} /></H>
      <p className="mt-1 text-sm text-muted-foreground"><Named text={desc} /></p>
    </div>
  );
}

// Checked facts, side by side.
function Versus({ them, title, sub, rows, note, sources }: NonNullable<Landing["versus"]>) {
  return (
    <section className="border-t">
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
        <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h2>
        <p className="mt-2 max-w-2xl text-muted-foreground">{sub}</p>
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <VersusCard name="Redial" rows={rows.map((r) => [r.label, r.us])} strong />
          <VersusCard name={them} rows={rows.flatMap((r) => (r.them ? [[r.label, r.them]] : []))} />
        </div>
        <p className="mt-4 max-w-3xl text-xs text-muted-foreground">
          {note} {them} facts read on {sources.join(" and ")} on {PRICES_CHECKED} and may have changed. Taxes and fees not included. {them} is a trademark of its owner, which isn&apos;t affiliated with Redial.
        </p>
      </div>
    </section>
  );
}

function VersusCard({ name, rows, strong }: { name: string; rows: string[][]; strong?: boolean }) {
  return (
    <div className={strong ? "rounded-2xl bg-foreground p-6 text-background" : "rounded-2xl border p-6"}>
      <h3 className="text-lg font-semibold">{name}</h3>
      <dl className="mt-4 divide-y divide-current/15">
        {rows.map(([label, value]) => (
          <div key={label} className="py-3">
            <dt className="text-xs opacity-75">{label}</dt>
            <dd className="mt-0.5 font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      {strong && (
        <div className="mt-3 rounded-xl border border-current/25 p-4">
          <p className="font-semibold">Want a real person too? Add Live Agents</p>
          <dl className="mt-3 space-y-2 text-sm">
            {LIVE_AGENT_BILLING.map((x) => (
              <div key={x.label} className="grid gap-x-3 sm:grid-cols-[6rem_minmax(0,1fr)]"><dt className="font-medium">{x.label}</dt><dd className="opacity-80">{x.text}</dd></div>
            ))}
          </dl>
          <p className="mt-3 text-xs opacity-75">Optional. Each agent sets a rate, and a service fee is shown before you book. <Link href="/live-agents/how-it-works#pricing" className="underline underline-offset-2">See Live Agent rates</Link></p>
        </div>
      )}
    </div>
  );
}
