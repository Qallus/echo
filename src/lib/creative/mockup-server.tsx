import "server-only";
import { ImageResponse } from "next/og";
import type { SupabaseClient } from "@supabase/supabase-js";
import { creativeFonts, kitFonts } from "./fonts";
import { forSize, type Layout } from "./layout";
import { MockupImage, type Screen } from "./mockup";
import { backgroundById, canvasById, frameById, type MockupSpec } from "./mockup-options";

// Draws a mockup of a design. Used by /api/creative/mockup (preview and
// download) and by "Save to design". The user's client reads everything (RLS).

const PATH = /^(?:redial|ws\/[0-9a-f-]{36})\/[\w./-]+$/;
export const SCENE_PATH = /^(?:redial|ws\/[0-9a-f-]{36})\/scenes\/[0-9a-f-]{36}\.(png|jpg|webp)$/;

const darker = (hex: string, k = 0.55) => {
  const n = parseInt(hex.slice(1), 16);
  const ch = (s: number) => Math.round(((n >> s) & 255) * k).toString(16).padStart(2, "0");
  return `#${ch(16)}${ch(8)}${ch(0)}`;
};

export async function drawMockup(db: SupabaseClient, spec: MockupSpec, max = 0): Promise<ImageResponse | null> {
  const frame = frameById(spec.frame), canvas = canvasById(spec.canvas), bg = backgroundById(spec.bg);
  if (!frame || !canvas || !bg) return null;

  const { data: c } = await db.from("creatives").select("id, current_version_id").eq("id", spec.creativeId).maybeSingle();
  if (!c) return null;
  const { data: rows } = await db.from("creative_versions").select("id, layout, art").eq("creative_id", c.id).order("created_at", { ascending: false }).limit(30);
  const versions = rows ?? [];
  const current = versions.find((v) => v.id === c.current_version_id) ?? versions[0];
  if (!current) return null;
  // Three phones: the current design plus the two newest other versions.
  const picked = spec.frame === "phones" ? [current, ...versions.filter((v) => v.id !== current.id).slice(0, 2)] : [current];

  const files = new Map<string, Promise<string | null>>();
  const dataUrl = (path: string | null | undefined) => {
    if (!path || !PATH.test(path)) return Promise.resolve(null);
    if (!files.has(path)) {
      files.set(path, db.storage.from("creatives").download(path).then(async ({ data }) =>
        data ? `data:${data.type || "image/png"};base64,${Buffer.from(await data.arrayBuffer()).toString("base64")}` : null));
    }
    return files.get(path)!;
  };

  const screens: Screen[] = await Promise.all(picked.map(async (v) => {
    const layout = forSize(v.layout as Layout, frame.size);
    const [art, logo] = await Promise.all([dataUrl((v.art as { path?: string } | null)?.path), dataUrl(layout.logo)]);
    return { layout, art, logo };
  }));

  const kit = await kitFonts(db, screens.flatMap((s) => [s.layout.font?.heading, s.layout.font?.body]));
  for (const s of screens) s.fonts = { heading: kit.family.get(s.layout.font?.heading ?? "") ?? null, body: kit.family.get(s.layout.font?.body ?? "") ?? null };
  const accent = screens[0].layout.colors.accent;
  const scene = spec.bg === "scene" && spec.scene && SCENE_PATH.test(spec.scene) ? await dataUrl(spec.scene) : null;
  const background = spec.bg === "brand" ? `radial-gradient(circle at 50% 35%, ${accent} 0%, ${darker(accent)} 60%, ${darker(accent, 0.25)} 100%)`
    : spec.bg === "clear" || spec.bg === "scene" ? null
    : bg.css;

  const scale = max && Math.max(canvas.w, canvas.h) > max ? max / Math.max(canvas.w, canvas.h) : 1;
  const w = Math.round(canvas.w * scale), h = Math.round(canvas.h * scale);
  return new ImageResponse(
    <MockupImage frame={frame.id} w={w} h={h} screens={screens} background={background} scene={scene} ui={spec.ui !== false} />,
    { width: w, height: h, fonts: [...(await creativeFonts()), ...kit.entries] },
  );
}

/** Reads a mockup spec from query parameters (null if anything is off). */
export function specFromQuery(q: URLSearchParams): MockupSpec | null {
  const d = q.get("d") ?? "";
  if (!/^[0-9a-f-]{36}$/.test(d)) return null;
  const spec = {
    creativeId: d, frame: q.get("frame") ?? "", bg: q.get("bg") ?? "", canvas: q.get("canvas") ?? "",
    scene: q.get("scene"), ui: q.get("ui") !== "0",
  };
  if (!frameById(spec.frame) || !backgroundById(spec.bg) || !canvasById(spec.canvas)) return null;
  return spec as MockupSpec;
}
