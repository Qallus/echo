import Image from "next/image";
import { cn } from "@/lib/utils";

// The photographs for the one-call homepage. Each is optional: until it's
// generated (and saved under public/marketing/call-home) the act shows a warm
// painted stand-in, so the page works either way.
export const ART = ["kitchen", "phone", "front", "dust", "living", "living-night", "kitchen-morning", "kitchen-day", "answer-wide", "answer-leaves", "kitchen-night2", "office-room", "office-ruth", "office-plant"] as const;
export type ArtName = (typeof ART)[number];
export type Art = Partial<Record<ArtName, boolean>>;

const FALLBACK: Partial<Record<ArtName, string>> = {
  kitchen: "radial-gradient(120% 80% at 75% 30%, #8a5a3a 0%, #4a3021 35%, #1a1410 75%)",
  living: "radial-gradient(90% 70% at 30% 35%, #6b4a33 0%, #2e2119 45%, #120e0b 85%)",
  "living-night": "radial-gradient(60% 50% at 25% 40%, #5c4026 0%, #1d1611 50%, #0b0908 90%)",
  "kitchen-night2": "radial-gradient(70% 60% at 70% 35%, #24304f 0%, #141821 45%, #0a0a0c 90%)",
};

// One full-bleed plane, cover-fitted. `focus` is the object-position.
export function Plate({ art, name, className, focus = "50% 50%", priority, eager, sizes = "100vw" }: {
  art: Art; name: ArtName; className?: string; focus?: string; priority?: boolean; eager?: boolean; sizes?: string;
}) {
  if (art[name]) {
    return (
      <div className={cn("absolute inset-0", className)}>
        <Image src={`/marketing/call-home/${name}.webp`} alt="" fill priority={priority} loading={eager && !priority ? "eager" : undefined} sizes={sizes} className="object-cover" style={{ objectPosition: focus }} />
      </div>
    );
  }
  const bg = FALLBACK[name];
  return bg ? <div className={cn("absolute inset-0", className)} style={{ background: bg }} /> : null;
}
