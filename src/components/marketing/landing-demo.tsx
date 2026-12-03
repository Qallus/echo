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

const KINDS: Record<Landing["kind"], React.ComponentType<Props>> = {
  feature: dynamic(() => import("./hero-demo/feature-scenes").then((m) => function FeatureDemo({ slug, name }: Props) { return <Phone scenes={m.FEATURE_DEMOS[slug]} name={name} />; })),
  industry: dynamic(() => import("./hero-demo/industry-scenes").then((m) => function IndustryDemo({ slug, name }: Props) { return <Phone scenes={m.INDUSTRY_DEMOS[slug]} name={name} />; })),
  compare: dynamic(() => import("./hero-demo/compare-scenes").then((m) => function CompareDemo({ slug, name }: Props) { return <Phone scenes={m.COMPARE_DEMOS[slug]} name={name} />; })),
};

export function LandingDemo({ kind, ...props }: Props & { kind: Landing["kind"] }) {
  const Demo = KINDS[kind];
  return <Demo {...props} />;
}
