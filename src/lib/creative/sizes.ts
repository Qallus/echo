// Size presets for Design. Digital now; print sizes (from Ctrl+P's catalog)
// come in their own step with bleed and DPI.

export type SizePreset = { id: string; label: string; group: string; w: number; h: number };

export const DIGITAL_SIZES: SizePreset[] = [
  { id: "story", label: "Story / Reel", group: "Social", w: 1080, h: 1920 },
  { id: "post", label: "Portrait post", group: "Social", w: 1080, h: 1350 },
  { id: "square", label: "Square post", group: "Social", w: 1080, h: 1080 },
  { id: "link", label: "Facebook / LinkedIn", group: "Social", w: 1200, h: 628 },
  { id: "rect", label: "Medium rectangle 300×250", group: "Display ads", w: 300, h: 250 },
  { id: "leader", label: "Leaderboard 728×90", group: "Display ads", w: 728, h: 90 },
  { id: "sky", label: "Skyscraper 160×600", group: "Display ads", w: 160, h: 600 },
  { id: "mobile", label: "Mobile banner 320×50", group: "Display ads", w: 320, h: 50 },
  { id: "email", label: "Email header", group: "Email & SMS", w: 600, h: 200 },
  { id: "mms", label: "MMS picture", group: "Email & SMS", w: 640, h: 1136 },
  { id: "hero", label: "Landing hero", group: "Web", w: 1920, h: 1080 },
  { id: "flyer", label: "Flyer (letter)", group: "Web", w: 1275, h: 1650 },
];

export const sizeById = (id: string) => DIGITAL_SIZES.find((s) => s.id === id);

// The sizes a type starts with (all can be changed).
export const DEFAULT_SIZES: Record<string, string[]> = {
  ad: ["story", "square", "rect"],
  social: ["post", "square"],
  story: ["story"],
  email: ["email"],
  sms: ["mms"],
  hero: ["hero"],
  flyer: ["flyer"],
  display: ["rect", "leader", "sky", "mobile"],
};

export const CAMPAIGN_PACK = DIGITAL_SIZES.map((s) => s.id);

/** The shape the AI art is made in, from the first size picked. */
export function artShape(sizeIds: string[]): "portrait" | "landscape" | "square" {
  const s = sizeById(sizeIds[0] ?? "") ?? DIGITAL_SIZES[0];
  const r = s.h / s.w;
  return r > 1.2 ? "portrait" : r < 0.83 ? "landscape" : "square";
}
