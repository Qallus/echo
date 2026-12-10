import { z } from "zod";

// A design is two layers: AI art (no text) and this layout, which Redial
// draws on top so words, prices and buttons are crisp and spelled right.
// Changing text, colors or size re-renders with no AI cost.

export const TEMPLATES = [
  { id: "photo", label: "Photo hero", hint: "Full photo, headline and button at the bottom" },
  { id: "sticker", label: "Sticker", hint: "A bold badge on a textured scene" },
  { id: "split", label: "Split panel", hint: "Headline panel above the product" },
] as const;
export type TemplateId = (typeof TEMPLATES)[number]["id"];

export const STYLES = [
  "Bold retail", "Clean minimal", "Luxury", "Playful", "Photo-real", "Sticker on a wall", "Split panel",
] as const;

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const colorsSchema = z.object({
  bg: hex.describe("panel background"),
  fg: hex.describe("text on the panel background"),
  accent: hex.describe("brand color for badges and buttons"),
  accentFg: hex.describe("text on the accent color"),
});
export type Colors = z.infer<typeof colorsSchema>;

export const textSchema = z.object({
  brand: z.string().max(40).describe("the business or brand name shown on the ad"),
  headline: z.string().max(48).describe("2 to 6 words, the offer or hook"),
  subhead: z.string().max(90).describe("one short supporting line, or empty"),
  cta: z.string().max(24).describe("button text, 1 to 3 words"),
  footer: z.string().max(60).describe("address, website or phone if given, else empty"),
});
export type LayoutText = z.infer<typeof textSchema>;

/** `logo`: the brand kit's logo (a storage path), drawn in place of the brand name.
 *  `scale`: headline size (1 = automatic). `bySize`: a different template for one size.
 *  `font`: the brand kit's font files (storage paths). `style`: button shape, capitals. */
export type Layout = {
  template: TemplateId; colors: Colors; text: LayoutText; logo?: string | null;
  scale?: number; bySize?: Record<string, { template?: TemplateId }>;
  font?: { heading?: string | null; body?: string | null };
  style?: { button?: "pill" | "rounded" | "square"; uppercase?: boolean };
};

const templateId = z.enum(["photo", "sticker", "split"]);
const storagePath = z.string().regex(/^(?:redial|ws\/[0-9a-f-]{36})\/[\w./-]+$/).max(400);

/** What the editor may save or preview (checked on the server). */
export const layoutSchema = z.object({
  template: templateId,
  colors: colorsSchema,
  text: textSchema,
  logo: storagePath.nullable().optional(),
  scale: z.number().min(0.6).max(1.5).optional(),
  bySize: z.record(z.string().max(20), z.object({ template: templateId.optional() })).optional(),
  font: z.object({ heading: storagePath.nullable().optional(), body: storagePath.nullable().optional() }).optional(),
  style: z.object({ button: z.enum(["pill", "rounded", "square"]).optional(), uppercase: z.boolean().optional() }).optional(),
});

/** The layout for one size: its own template if it has one. */
export const forSize = (l: Layout, size: string): Layout => ({ ...l, template: l.bySize?.[size]?.template ?? l.template });

export const briefSchema = z.object({
  title: z.string().max(80).describe("a short name for this design in the library"),
  text: textSchema,
  colors: colorsSchema,
  variations: z.array(z.object({
    template: z.enum(["photo", "sticker", "split"]),
    art: z.string().max(900).describe("the picture only: subject, setting, lighting, camera, mood. Never any words, letters, signs or logos."),
    colors: colorsSchema.nullable().describe("other colors for this variation, or null to keep the brand colors"),
  })).length(3),
});
export type Brief = z.infer<typeof briefSchema>;

export const DEFAULT_COLORS: Colors = { bg: "#fde7c4", fg: "#1f1a17", accent: "#f2a33a", accentFg: "#ffffff" };
