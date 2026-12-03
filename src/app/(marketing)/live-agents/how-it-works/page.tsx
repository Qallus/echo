import Link from "next/link";
import {
  ArrowRight, AudioLines, Bot, CalendarClock, CalendarDays, CircleDollarSign, Clock3, Headset, Languages, MessageSquareText, Moon,
  PhoneForwarded, Rocket, Search, ShieldCheck, Sparkles, Sun, UserRoundCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { FaqSection } from "@/components/marketing/faq-list";
import { InterestButton } from "@/components/live-agents/interest-dialog";
import { getFees, listSkills } from "@/lib/live-agents/data";
import { feeSplit, money } from "@/lib/live-agents/types";

export const metadata = {
  title: "How Redial Live Agents work · On-demand phone coverage",
  description: "Your Redial AI answers every call and hands callers who need a person to a Live Agent you picked, details captured. Book on demand or by the shift.",
  alternates: { canonical: "/live-agents/how-it-works" },
};

const STEPS = [
  { icon: Bot, title: "Your Redial AI answers every call", desc: "It greets callers by your business name, answers common questions, screens spam and takes messages on its own." },
  { icon: Search, title: "Pick your Live Agents", desc: "Browse real people our team has reviewed. Hear their voice samples and compare skills, languages, experience, availability and rates." },
  { icon: CalendarDays, title: "Book the coverage you need", desc: "Per minute when calls need a person, scheduled shifts for lunch or launch day, or a monthly block of hours." },
  { icon: PhoneForwarded, title: "A person picks up when you can't", desc: "Your phone rings first. If you don't answer, the call goes to your Live Agent, who sees the number and why they're calling." },
  { icon: CircleDollarSign, title: "Pay through Redial", desc: "One bill for every agent. You have 72 hours to report a problem." },
];

const DOES: { icon: typeof Headset; title: string; desc: string; soon?: boolean }[] = [
  { icon: Headset, title: "Answer", desc: "Greet callers in your business's name using the script you wrote." },
  { icon: Bot, title: "Know why they're calling", desc: "Your agent sees what Redial learned before the call reached them." },
  { icon: MessageSquareText, title: "Keep you posted", desc: "Message each other on Redial. No phone numbers shared." },
  { icon: PhoneForwarded, title: "Transfer", desc: "Put a caller through to your team, with a heads-up first.", soon: true },
  { icon: CalendarClock, title: "Schedule", desc: "Book and change appointments for you.", soon: true },
  { icon: Sparkles, title: "Follow your playbook", desc: "Call steps, talk track, products and services on their screen.", soon: true },
];

const USES = [
  { icon: Clock3, title: "Overflow", desc: "When every line is busy, the next caller still reaches a person." },
  { icon: Moon, title: "After hours", desc: "Evenings, overnights and weekends, with emergencies sorted from what can wait." },
  { icon: Sun, title: "Lunch and breaks", desc: "Keep the front desk covered while your team steps away." },
  { icon: Languages, title: "Bilingual lines", desc: "Spanish, Mandarin, French and more, without hiring for every language." },
  { icon: Rocket, title: "Launch days and events", desc: "Book extra hands by the shift when you expect a rush." },
  { icon: UserRoundCheck, title: "A virtual receptionist", desc: "The same familiar voice every week on a monthly plan." },
];

const FAQ = [
  { q: "Does the AI still answer first?", a: "Yes. Your Redial AI answers every call, handles what it can, and rings you when a caller needs a person. If you don't pick up and your Live Agent is on, the call goes to them." },
  { q: "What happens if the Live Agent doesn't pick up?", a: "If they don't answer within about 20 seconds, the caller can leave a message. You're not billed for calls they didn't answer." },
  { q: "How is a Live Agent billed?", a: "On-demand is billed per connected minute, weekly. Shifts are authorized when you book and charged after the shift. Monthly plans include a block of hours, then per-minute. Redial adds a service fee to the agent's rate, shown before you book." },
  { q: "Can I listen to calls or take over?", a: "Not yet on Live Agent calls. Listening in, coaching and taking over work on calls your Redial AI is handling. You can message your agent any time." },
  { q: "Will the Live Agent see my customers' phone numbers?", a: "Calls reach the agent through Redial, never their personal phone, and messages between you and the agent stay on Redial. They do see the caller's number on their screen during the call." },
  { q: "How are Live Agents vetted?", a: "Every profile is reviewed by the Redial team before it goes live, and we check voice samples and photos. Stripe verifies an agent's identity before paying them. A badge on the profile shows any extra checks." },
  { q: "Can I choose agents by accent, age or gender?", a: "No. You can filter by skills, languages, industries, availability, experience and rate. Voice samples let you hear tone and clarity; they aren't for screening personal traits." },
];

export default async function HowItWorksPage() {
  const [skills, fees] = await Promise.all([listSkills(), getFees()]);
  const ex = feeSplit(3000, fees);

  return (
    <>
      <section className="mx-auto w-full max-w-6xl px-4 pt-16 pb-12 sm:px-6 sm:pt-24">
        <p className="text-sm font-medium text-muted-foreground">Redial Live Agents · How it works</p>
        <h1 className="mt-3 max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-6xl">Live Agents. Real people for your calls, on demand.</h1>
        <p className="mt-5 max-w-2xl text-lg text-muted-foreground">
          Live Agents answer calls for your business. Your Redial AI handles the routine calls; people we&apos;ve reviewed take the calls that need a human touch.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button size="lg" nativeButton={false} render={<Link href="/live-agents" />}>Browse Live Agents <ArrowRight /></Button>
          <Button size="lg" variant="outline" nativeButton={false} render={<Link href="/live-agents/for/business-playbook" />}>See what agents see</Button>
          <InterestButton kind="business" size="lg" variant="outline" skills={skills} source="/live-agents/how-it-works">Request coverage</InterestButton>
        </div>
      </section>

      <section className="border-t">
        <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6">
          <ol className="grid gap-4 md:grid-cols-5">
            {STEPS.map(({ icon: Icon, title, desc }, i) => (
              <li key={title} className="rounded-2xl border bg-muted/30 p-5">
                <div className="flex items-start gap-3">
                  <span className="relative flex size-11 shrink-0 items-center justify-center rounded-xl border bg-background">
                    <Icon className="size-5" />
                    <span className="absolute -top-2 -left-2 flex size-5 items-center justify-center rounded-full bg-foreground text-[11px] font-semibold text-background" aria-label={`Step ${i + 1}`}>{i + 1}</span>
                  </span>
                  <h2 className="pt-0.5 font-semibold leading-snug">{title}</h2>
                </div>
                <p className="mt-3 text-sm text-muted-foreground">{desc}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="border-t bg-muted/30">
        <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="text-sm font-medium text-muted-foreground">The handoff</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">Your Live Agent knows why they&apos;re calling before they say hello.</h2>
            <p className="mt-4 text-muted-foreground">The Redial AI finds out why they&apos;re calling, then sends the call to your Live Agent&apos;s Agent Desk. They see your business name, the caller&apos;s number, the reason and your script.</p>
          </div>
          {/* An illustration of the Agent Desk call card. */}
          <div className="rounded-3xl bg-[radial-gradient(120%_120%_at_0%_0%,#3f3f46_0%,#18181b_55%,#09090b_100%)] p-5 text-white shadow-xl sm:p-7" aria-hidden>
            <div className="flex items-center justify-between text-xs text-white/60">
              <span className="inline-flex items-center gap-1.5"><AudioLines className="size-4 text-white/80" /> REDIAL · Agent Desk</span>
              <span className="inline-flex items-center gap-1.5"><span className="size-2 animate-pulse rounded-full bg-emerald-400" /> Incoming call</span>
            </div>
            <div className="mt-5 rounded-2xl bg-white/10 p-4">
              <p className="text-xs tracking-wide text-white/60 uppercase">Desert Air</p>
              <p className="mt-1 text-lg font-semibold">(602) 555-0147</p>
              <p className="mt-1 text-sm text-white/70">Redial captured: AC is blowing warm air.</p>
            </div>
            <div className="mt-3 rounded-2xl border border-white/10 p-4">
              <p className="inline-flex items-center gap-1.5 text-xs text-white/60"><MessageSquareText className="size-3.5" /> How Desert Air wants calls answered</p>
              <p className="mt-1 text-sm">&ldquo;Thanks for calling Desert Air. Ask for the address first.&rdquo;</p>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
              <span className="rounded-xl bg-white/10 py-2.5 text-center">Let it go to voicemail</span>
              <span className="rounded-xl bg-emerald-500 py-2.5 text-center font-medium text-neutral-950">Answer</span>
            </div>
          </div>
        </div>
      </section>

      <section className="border-t">
        <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
          <p className="text-sm font-medium text-muted-foreground">On every call</p>
          <h2 className="mt-2 max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl">What a Live Agent can do for your callers</h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {DOES.map(({ icon: Icon, title, desc, soon }) => (
              <div key={title} className={soon ? "rounded-2xl border border-dashed p-6" : "rounded-2xl border p-6"}><div className="flex items-center justify-between"><Icon className="size-5" />{soon && <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-medium">Coming soon</span>}</div><h3 className="mt-4 font-semibold">{title}</h3><p className="mt-1 text-sm text-muted-foreground">{desc}</p></div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t bg-muted/30">
        <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
          <p className="text-sm font-medium text-muted-foreground">When businesses book a Live Agent</p>
          <h2 className="mt-2 max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl">Coverage for the moments your team can&apos;t answer</h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {USES.map(({ icon: Icon, title, desc }) => (
              <div key={title} className="rounded-2xl border bg-background p-6"><Icon className="size-5" /><h3 className="mt-4 font-semibold">{title}</h3><p className="mt-1 text-sm text-muted-foreground">{desc}</p></div>
            ))}
          </div>
        </div>
      </section>

      <section id="pricing" className="border-t">
        <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
          <p className="text-sm font-medium text-muted-foreground">Pricing</p>
          <h2 className="mt-2 max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl">Each Live Agent sets their rate. You see the total before you book.</h2>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {[
              { t: "On-demand", p: "Per connected minute", d: "A person only when a call needs one. 1-minute minimum per call, billed weekly. Unanswered calls are free." },
              { t: "Shifts", p: "Per hour", d: "Book a block of time: lunch, a launch day, Saturday mornings. Authorized when you book, charged after the shift." },
              { t: "Monthly", p: "A block of hours", d: "A regular virtual receptionist. Hours included each month, then per minute. Cancel any month." },
            ].map((c) => (
              <div key={c.t} className="rounded-2xl border p-6"><p className="text-sm text-muted-foreground">{c.p}</p><h3 className="mt-1 text-xl font-semibold">{c.t}</h3><p className="mt-2 text-sm text-muted-foreground">{c.d}</p></div>
            ))}
          </div>
          <div className="mt-6 flex items-start gap-3 rounded-2xl border bg-muted/30 p-5 text-sm">
            <ShieldCheck className="mt-0.5 size-5 shrink-0" />
            <p className="text-muted-foreground">
              Redial adds a {fees.businessFeePercent}% service fee to the agent&apos;s rate. For example, a {money(3000)}/hour shift costs you {money(ex.business, { exact: true })}/hour.
              The fee covers payments, call routing, recording and summaries, and dispute protection. A Redial Business line is required.
            </p>
          </div>
        </div>
      </section>

      <FaqSection items={FAQ} title="Questions about Live Agents" />

      <section className="border-t">
        <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6">
          <div className="relative overflow-hidden rounded-3xl bg-[radial-gradient(120%_120%_at_0%_0%,#3f3f46_0%,#18181b_55%,#09090b_100%)] px-6 py-14 text-center text-white sm:px-12">
            <Headset className="mx-auto size-8 text-white/80" />
            <h2 className="mx-auto mt-4 max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-5xl">Find the right voice for your business.</h2>
            <p className="mx-auto mt-4 max-w-xl text-white/70">Browse Live Agents now, or tell us what you need and we&apos;ll match you.</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Button size="lg" className="bg-white text-neutral-900 hover:bg-white/90" nativeButton={false} render={<Link href="/live-agents" />}>Browse Live Agents <ArrowRight /></Button>
              <InterestButton kind="business" size="lg" variant="outline" className="border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white" source="/live-agents/how-it-works#cta">Request coverage</InterestButton>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
