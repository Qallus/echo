import type { Layout } from "./layout";
import { colorDistance, layoutColors, type KitTokens } from "./tokens";
import type { KitComponents, KitFonts } from "./types";

// What a brand kit sets on a design, and the editor's brand check. Client-safe.

export type KitLike = {
  colors: Partial<Record<string, string>>; logo_path: string | null;
  tokens?: Partial<KitTokens> | null; fonts?: KitFonts | null; components?: KitComponents | null;
};

export type KitLook = { colors: Layout["colors"] | null; logo: string | null; font: NonNullable<Layout["font"]>; style: NonNullable<Layout["style"]> };

/** Colors, logo, fonts and button style from a kit. */
export function kitLook(kit: KitLike): KitLook {
  const c = kit.colors;
  const t = kit.tokens;
  const fromTokens = t?.color && t.roles ? layoutColors({ color: t.color, roles: t.roles, font: t.font ?? {}, radius: t.radius ?? {} }) : null;
  const colors = c?.accent && c.bg && c.fg && c.accentFg ? { bg: c.bg, fg: c.fg, accent: c.accent, accentFg: c.accentFg } : fromTokens;
  const r = t?.radius?.button;
  const button = kit.components?.button ?? (r === undefined ? undefined : r >= 20 ? "pill" : r <= 2 ? "square" : "rounded");
  return {
    colors, logo: kit.logo_path,
    font: { heading: kit.fonts?.heading?.path ?? null, body: kit.fonts?.body?.path ?? null },
    style: { ...(button ? { button } : {}), ...(kit.components?.uppercase ? { uppercase: true } : {}) },
  };
}

/** Puts a kit's look onto a layout (keeps the words and template). */
export function applyKit(layout: Layout, kit: KitLike): Layout {
  const look = kitLook(kit);
  return {
    ...layout,
    colors: look.colors ?? layout.colors,
    logo: look.logo ?? layout.logo ?? null,
    font: look.font.heading || look.font.body ? look.font : undefined,
    style: Object.keys(look.style).length ? look.style : undefined,
  };
}

/** Every brand color in a kit. */
export function kitPalette(kit: KitLike): string[] {
  const all = [...Object.values(kit.colors ?? {}), ...Object.values(kit.tokens?.color ?? {}), ...Object.values(kit.tokens?.roles ?? {})];
  return [...new Set(all.filter((v): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)).map((v) => v.toLowerCase()))];
}

export type BrandIssue =
  | { kind: "color"; key: keyof Layout["colors"]; value: string; nearest: string }
  | { kind: "font" } | { kind: "button"; want: string } | { kind: "caps" } | { kind: "logo" };

const NEAR = 18; // RGB distance under which a color counts as the brand's
const neutral = (hex: string) => { const n = parseInt(hex.slice(1), 16); const ch = [n >> 16, (n >> 8) & 255, n & 255]; return ch.every((c) => c >= 0xf0) || ch.every((c) => c <= 0x30); };

/** What in a layout doesn't match its kit. Off-white and near-black text are allowed. */
export function brandCheck(layout: Layout, kit: KitLike): BrandIssue[] {
  const issues: BrandIssue[] = [];
  const palette = kitPalette(kit);
  if (palette.length) {
    for (const key of ["bg", "fg", "accent", "accentFg"] as const) {
      const value = layout.colors[key].toLowerCase();
      if ((key === "fg" || key === "accentFg") && neutral(value)) continue;
      const nearest = palette.reduce((best, p) => colorDistance(p, value) < colorDistance(best, value) ? p : best, palette[0]);
      if (colorDistance(nearest, value) > NEAR) issues.push({ kind: "color", key, value, nearest });
    }
  }
  const look = kitLook(kit);
  if ((look.font.heading && layout.font?.heading !== look.font.heading) || (look.font.body && layout.font?.body !== look.font.body)) issues.push({ kind: "font" });
  if (look.style.button && (layout.style?.button ?? "pill") !== look.style.button) issues.push({ kind: "button", want: look.style.button });
  if (look.style.uppercase && !layout.style?.uppercase) issues.push({ kind: "caps" });
  if (look.logo && layout.logo !== look.logo) issues.push({ kind: "logo" });
  return issues;
}
