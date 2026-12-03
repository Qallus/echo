import Link from "next/link";
import {
  ArrowRight, Bot, CalendarRange, Check, CircleDollarSign, Clock, FileText, Headset, House, ListOrdered, MapPin, MessageSquareQuote, Mic, Package, Pause, Phone, Shield, Star, ToggleRight, UsersRound, Wifi, type LucideIcon,
} from "lucide-react";
import { DeskMonitor } from "@/components/marketing/desk-preview";
import { FaqSection } from "@/components/marketing/faq-list";
import { JsonLd } from "@/components/marketing/json-ld";
import { AgentDemo } from "@/components/marketing/landing-demo";
import { Button } from "@/components/ui/button";
import { AGENT_LANDINGS, agentLandingPath, type AgentIcon, type AgentLanding } from "@/lib/marketing/agent-landings";
import { cn } from "@/lib/utils";
import { breadcrumbJsonLd } from "@/lib/seo";

// One layout for the Live Agent pages (content in lib/marketing/agent-landings.ts).

const ICONS: Record<AgentIcon, LucideIcon> = {
  clock: Clock, home: House, dollar: CircleDollarSign, mic: Mic, shield: Shield, bot: Bot, wifi: Wifi, calendar: CalendarRange, map: MapPin, users: UsersRound,
  list: ListOrdered, chat: MessageSquareQuote, phone: Phone, box: Package, switch: ToggleRight, file: FileText, star: Star, pause: Pause,
};
const STEPS = [
  { title: "Make your profile", desc: "A photo, your skills and your languages." },
  { title: "Record your voice", desc: "Short clips so businesses can hear you." },
  { title: "Set rates and hours", desc: "Change them when life changes." },
  { title: "Get approved", desc: "Our team reviews you. Then businesses can book you." },
];

export function AgentLandingPage({ page, start, takeHome }: { page: AgentLanding; start: string; takeHome: { rate: string; agent: string; percent: number } }) {
  const join = page.kind !== "playbook";
  const main = join ? { href: start, label: "Create your profile" } : { href: "/live-agents", label: "Find a Live Agent" };
  const second = page.kind === "join" ? { href: "/live-agents/for/agent-desk", label: "See the Agent Desk" } : page.kind === "desk" ? { href: "/become-a-live-agent", label: "How it works" } : { href: "/live-agents/how-it-works", label: "How it works" };
  const desk = (
    <>
      <p className="mb-5 max-w-2xl text-sm text-muted-foreground">A sample desk with made-up names and prices. Call steps, talk track, people, extensions and products work today. Transfers, queues and live call status are coming soon.</p>
      <DeskMonitor start={page.kind === "playbook" ? 1 : 0} />
    </>
  );
  return (
    <>
      <JsonLd data={breadcrumbJsonLd(agentLandingPath(page), page.name)} />
      <section className={cn("mx-auto grid w-full max-w-6xl items-center gap-12 px-4 pt-16 pb-12 sm:px-6 sm:pt-24 lg:py-14", page.kind === "join" && "lg:grid-cols-[minmax(0,1fr)_22rem]")}>
        <div className={cn(page.kind !== "join" && "max-w-4xl")}>
          <p className="text-sm font-medium text-muted-foreground">{page.eyebrow}</p>
          <h1 className="mt-3 text-4xl font-semibold tracking-tight text-balance sm:text-6xl lg:text-5xl xl:text-6xl">{page.title}</h1>
          <p className="mt-5 max-w-2xl text-lg text-muted-foreground">{page.lead}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button size="lg" nativeButton={false} render={<Link href={main.href} />}>{main.label} <ArrowRight /></Button>
            <Button size="lg" variant="outline" nativeButton={false} render={<Link href={second.href} />}>{second.label}</Button>
          </div>
        </div>
        {/* The desk pages lead with the monitor on computers. */}
        <div className={cn(page.kind !== "join" && "lg:hidden")}><AgentDemo slug={page.slug} name={page.name} /></div>
        {page.kind !== "join" && <div className="hidden lg:block">{desk}</div>}
      </section>

      <section className={cn("border-t bg-muted/30", page.kind !== "join" && "lg:hidden")}>
        <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
          <h2 className="max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{page.kind === "playbook" ? "Your playbook, on their screen" : "Every business you answer for, on one screen"}</h2>
          <div className="mt-8">{desk}</div>
        </div>
      </section>

      <section className="border-t">
        <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">{page.points.title}</h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {page.points.items.map(({ icon, title, desc, soon }) => {
              const Icon = ICONS[icon];
              return (
                <div key={title} className={soon ? "rounded-2xl border border-dashed p-6" : "rounded-2xl border p-6"}>
                  <div className="flex items-center justify-between"><Icon className="size-5" />{page.kind !== "join" && <span className={soon ? "rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-medium" : "rounded-full bg-emerald-700 px-2.5 py-0.5 text-xs font-medium text-white"}>{soon ? "Coming soon" : "Today"}</span>}</div>
                  <h3 className="mt-4 font-semibold">{title}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {page.kind === "join" && (
        <section className="border-t bg-muted/30">
          <div className="mx-auto grid w-full max-w-6xl gap-4 px-4 py-20 sm:px-6 md:grid-cols-2">
            <div className="rounded-2xl border bg-background p-6">
              <h2 className="text-xl font-semibold">What you take home</h2>
              <p className="mt-4 text-sm text-muted-foreground">Example: you set {takeHome.rate} an hour</p>
              <p className="mt-1 text-4xl font-semibold">{takeHome.agent}<span className="text-base font-normal text-muted-foreground"> an hour to you</span></p>
              <p className="mt-3 text-sm text-muted-foreground">Redial keeps {takeHome.percent}% for payments, calls and support. This is an example, not a promise of work or income.</p>
            </div>
            {page.honest && (
              <div className="rounded-2xl border bg-background p-6">
                <h2 className="text-xl font-semibold">{page.honest.title}</h2>
                <ul className="mt-4 space-y-3 text-sm">{page.honest.items.map((t) => <li key={t} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0" />{t}</li>)}</ul>
              </div>
            )}
          </div>
        </section>
      )}

      {page.kind !== "playbook" && (
        <section className="border-t">
          <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
            <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Get started in four steps</h2>
            <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((s, i) => <li key={s.title} className="rounded-2xl border p-6"><span className="grid size-8 place-items-center rounded-full bg-foreground text-sm font-semibold text-background">{i + 1}</span><h3 className="mt-4 font-semibold">{s.title}</h3><p className="mt-1 text-sm text-muted-foreground">{s.desc}</p></li>)}
            </ol>
          </div>
        </section>
      )}

      <FaqSection items={page.faq} title="Questions" />

      <section className="border-t">
        <nav aria-label="Related" className="mx-auto flex w-full max-w-6xl flex-wrap gap-2 px-4 pt-12 sm:px-6">
          {AGENT_LANDINGS.filter((p) => p !== page).map((p) => <Link key={p.slug} href={agentLandingPath(p)} className="rounded-full border px-4 py-2 text-sm hover:bg-muted">{p.name}</Link>)}
        </nav>
        <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
          <div className="rounded-3xl bg-[radial-gradient(120%_120%_at_0%_0%,#3f3f46_0%,#18181b_55%,#09090b_100%)] px-6 py-14 text-center text-white sm:px-12">
            <Headset className="mx-auto size-8 text-white/80" />
            <h2 className="mx-auto mt-4 max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-5xl">{page.cta.title}</h2>
            <p className="mx-auto mt-4 max-w-xl text-white/75">{page.cta.sub}</p>
            <Button size="lg" className="mt-8 bg-white text-neutral-900 hover:bg-white/90" nativeButton={false} render={<Link href={main.href} />}>{main.label} <ArrowRight /></Button>
          </div>
        </div>
      </section>
    </>
  );
}
