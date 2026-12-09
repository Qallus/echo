// Size presets for Design: digital sizes in pixels, and print sizes from
// Ctrl+P's catalog (controlp.io) in inches with bleed, safe zone and DPI.

/** Print sizes: trim size in inches, bleed and safe margin (inches), the DPI
 *  the file is made at, and the Ctrl+P product it's ordered as. */
export type PrintSpec = { inW: number; inH: number; bleed: number; safe: number; dpi: number; product: string; productName: string; note?: string };
/** `w`/`h`: pixels. For print sizes that's the full size with bleed, at `dpi`. */
export type SizePreset = { id: string; label: string; group: string; w: number; h: number; print?: PrintSpec };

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

const print = (id: string, label: string, group: string, inW: number, inH: number, spec: Omit<PrintSpec, "inW" | "inH">): SizePreset => ({
  id, label, group, print: { inW, inH, ...spec },
  w: Math.round((inW + 2 * spec.bleed) * spec.dpi), h: Math.round((inH + 2 * spec.bleed) * spec.dpi),
});
const CARD = { bleed: 0.125, safe: 0.125, dpi: 300, product: "business-cards", productName: "Business Cards" };
const SIGN = { bleed: 0.25, safe: 0.5, dpi: 150 };
const BIG = { bleed: 0.5, safe: 1.5, dpi: 100 };

// Ctrl+P's products (controlp.io/products/<slug>). Prices always come from Ctrl+P.
export const PRINT_SIZES: SizePreset[] = [
  print("card", "Business card 3.5×2", "Print · Cards", 3.5, 2, CARD),
  print("card-square", "Square card 2.5×2.5", "Print · Cards", 2.5, 2.5, CARD),
  print("yard", "Yard sign 24×18", "Print · Signs", 24, 18, { ...SIGN, product: "yard-signs", productName: "Yard Signs" }),
  print("yard-tall", "Yard sign 18×24", "Print · Signs", 18, 24, { ...SIGN, product: "yard-signs", productName: "Yard Signs" }),
  print("aframe", "A-frame 24×36", "Print · Signs", 24, 36, { ...SIGN, product: "a-frame-signs", productName: "A-Frame Signs" }),
  print("rigid", "Rigid sign 18×24", "Print · Signs", 18, 24, { ...SIGN, product: "rigid-signs", productName: "Rigid Signs" }),
  print("foam", "Foam board 24×36", "Print · Signs", 24, 36, { ...SIGN, product: "foam-board-signs", productName: "Foam Board Signs" }),
  print("banner-3x6", "Banner 3×6 ft", "Print · Banners & displays", 72, 36, { ...BIG, product: "vinyl-banners", productName: "Vinyl Banners" }),
  print("banner-4x8", "Banner 4×8 ft", "Print · Banners & displays", 96, 48, { ...BIG, product: "vinyl-banners", productName: "Vinyl Banners" }),
  print("retract", "Retractable stand 33×78", "Print · Banners & displays", 33, 78, { ...BIG, product: "retractable-banner-stands", productName: "Retractable Banner Stands", note: "The bottom 4 in. sits inside the stand: keep words above it." }),
  print("xstand", "X-stand 24×63", "Print · Banners & displays", 24, 63, { ...BIG, product: "x-stand-banner", productName: "X-Stand Banner" }),
  print("pole", "Pole banner 18×48", "Print · Banners & displays", 18, 48, { ...BIG, product: "pole-banner-set", productName: "Pole Banner Set" }),
  print("wall-18x24", "Framed print 18×24", "Print · Wall art", 18, 24, { ...SIGN, product: "wall-art", productName: "Wall Art / Framed Prints" }),
  print("wall-24x36", "Framed print 24×36", "Print · Wall art", 24, 36, { ...SIGN, product: "wall-art", productName: "Wall Art / Framed Prints" }),
];

export const ALL_SIZES = [...DIGITAL_SIZES, ...PRINT_SIZES];
export const sizeById = (id: string) => ALL_SIZES.find((s) => s.id === id);

/** Print: px from the edge that words stay inside (bleed plus safe margin). */
export const printInset = (s: SizePreset, scale = 1) => (s.print ? (s.print.bleed + s.print.safe) * s.print.dpi * scale : 0);
/** Ctrl+P's page for a print size's product. */
export const ctrlpUrl = (s: SizePreset) => (s.print ? `https://controlp.io/products/${s.print.product}?size=${encodeURIComponent(`${s.print.inW}x${s.print.inH}`)}` : null);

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
  print: ["card", "yard", "aframe", "banner-3x6"],
};

/** Grand-opening print set added by "Campaign pack + print". */
export const PRINT_PACK = ["card", "yard", "aframe", "retract", "banner-3x6"];

export const CAMPAIGN_PACK = DIGITAL_SIZES.map((s) => s.id);

/** The shape the AI art is made in, from the first size picked. */
export function artShape(sizeIds: string[]): "portrait" | "landscape" | "square" {
  const s = sizeById(sizeIds[0] ?? "") ?? DIGITAL_SIZES[0];
  const r = s.h / s.w;
  return r > 1.2 ? "portrait" : r < 0.83 ? "landscape" : "square";
}
