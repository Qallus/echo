import Link from "next/link";
import { Button } from "@/components/ui/button";
import { FinalCta } from "@/components/marketing/home/final-cta";
import { MiniDashboards } from "@/components/marketing/platform/mini-dashboards";
import { Devices, IndustryTabs, LoopDiagram, Pillars } from "@/components/marketing/platform/platform-sections";

// The platform overview: Redial's screens moving, what it does, how it
// works, desktop and phone, and a story per industry. Not indexed until
// approved.
export const metadata = {
  title: "The Redial platform · Calls answered, screened, booked and remembered",
  description: "See Redial at work: an AI assistant that answers your calls, stops scams, books callbacks and keeps notes, on your computer and your phone.",
  robots: { index: false, follow: false },
};

function Section({ kicker, title, sub, muted, children }: { kicker: string; title: string; sub: string; muted?: boolean; children: React.ReactNode }) {
  return (
    <section className={muted ? "border-t bg-muted/30" : "border-t"}>
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
        <p className="text-sm font-medium text-muted-foreground">{kicker}</p>
        <h2 className="mt-2 max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{title}</h2>
        <p className="mt-3 max-w-2xl text-muted-foreground">{sub}</p>
        <div className="mt-10">{children}</div>
      </div>
    </section>
  );
}

export default function PlatformPage() {
  return (
    <>
      <section className="overflow-hidden">
        <div className="mx-auto w-full max-w-6xl px-4 pt-16 pb-10 text-center sm:px-6 md:pt-24">
          <p className="text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase">The Redial platform</p>
          <h1 className="mx-auto mt-4 max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl">One assistant for every call you get.</h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-balance text-muted-foreground">
            It answers, screens, books and takes notes, then shows you everything in one place. Here it is at work.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button size="lg" nativeButton={false} render={<Link href="/signup" />}>Start free</Button>
            <Button size="lg" variant="outline" nativeButton={false} render={<Link href="/pricing" />}>See pricing</Button>
          </div>
        </div>
        <div className="pb-16"><MiniDashboards /></div>
      </section>

      <Section kicker="What it does" title="Answer. Protect. Book. Remember." sub="Four jobs your phone never did on its own.">
        <Pillars />
      </Section>

      <Section muted kicker="How it works" title="Every call makes the next one better." sub="Your assistant listens, works out what the caller needs, acts on it, and learns from your rules and notes.">
        <LoopDiagram />
      </Section>

      <Section kicker="Desktop and phone" title="Same calls, same notes, wherever you are." sub="Work from the dashboard at your desk, or step into a live call from your phone.">
        <Devices />
      </Section>

      <Section muted kicker="Built for your business" title="See it with your calls." sub="Pick an industry to watch a real day play out.">
        <IndustryTabs />
      </Section>

      <FinalCta />
    </>
  );
}
