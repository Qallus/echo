"use client";

import dynamic from "next/dynamic";
import { AudioLines } from "lucide-react";
import type { Landing } from "@/lib/marketing/landing";
import { DeviceDemo, type DemoScene } from "./hero-demo/hero-demo";

// The animated phone in a landing page's hero. Each page has its own story,
// by slug; each kind of page loads only its own stories.
type Props = { slug: string; name: string };

function Phone({ scenes, name }: { scenes: DemoScene[] | undefined; name: string }) {
  if (!scenes) return null;
  return (
    <section aria-label={`${name} demo`} className="mx-auto w-full max-w-[330px]">
      <DeviceDemo phone scenes={scenes} title={name} Logo={AudioLines} />
    </section>
  );
}

const DEMOS: Record<Landing["kind"] | NonNullable<Landing["scenes"]>, React.ComponentType<Props>> = {
  feature: dynamic(() => import("./hero-demo/feature-scenes").then((m) => function FeatureDemo({ slug, name }: Props) { return <Phone scenes={m.FEATURE_DEMOS[slug]} name={name} />; })),
  industry: dynamic(() => import("./hero-demo/industry-scenes").then((m) => function IndustryDemo({ slug, name }: Props) { return <Phone scenes={m.INDUSTRY_DEMOS[slug]} name={name} />; })),
  compare: dynamic(() => import("./hero-demo/compare-scenes").then((m) => function CompareDemo({ slug, name }: Props) { return <Phone scenes={m.COMPARE_DEMOS[slug]} name={name} />; })),
  trades: dynamic(() => import("./hero-demo/trades-scenes").then((m) => function TradesDemo({ slug, name }: Props) { return <Phone scenes={m.TRADES_DEMOS[slug]} name={name} />; })),
  auto: dynamic(() => import("./hero-demo/auto-scenes").then((m) => function AutoDemo({ slug, name }: Props) { return <Phone scenes={m.AUTO_DEMOS[slug]} name={name} />; })),
  property: dynamic(() => import("./hero-demo/property-scenes").then((m) => function PropertyDemo({ slug, name }: Props) { return <Phone scenes={m.PROPERTY_DEMOS[slug]} name={name} />; })),
  venues: dynamic(() => import("./hero-demo/venue-scenes").then((m) => function VenueDemo({ slug, name }: Props) { return <Phone scenes={m.VENUE_DEMOS[slug]} name={name} />; })),
  medical: dynamic(() => import("./hero-demo/medical-scenes").then((m) => function MedicalDemo({ slug, name }: Props) { return <Phone scenes={m.MEDICAL_DEMOS[slug]} name={name} />; })),
};

export function LandingDemo({ kind, scenes, ...props }: Props & { kind: Landing["kind"]; scenes?: Landing["scenes"] }) {
  const Demo = DEMOS[scenes ?? kind];
  return <Demo {...props} />;
}

// The same phone on the Live Agent pages (/live-agents/for/*).
export const AgentDemo = dynamic(() => import("./hero-demo/agent-scenes").then((m) => function LiveAgentDemo({ slug, name }: Props) { return <Phone scenes={m.AGENT_DEMOS[slug]} name={name} />; }));
