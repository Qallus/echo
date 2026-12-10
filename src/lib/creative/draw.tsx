import "server-only";
import { ImageResponse } from "next/og";
import type { SupabaseClient } from "@supabase/supabase-js";
import { creativeFonts, kitFonts } from "./fonts";
import { CreativeImage } from "./render";
import { printInset, type SizePreset } from "./sizes";
import { forSize, type Layout } from "./layout";

// Draws a layout + art at one size as a PNG (the render route, share copies).
// The caller's client reads the files, so RLS decides what it can see.

const PATH = /^(?:redial|ws\/[0-9a-f-]{36})\/[\w./-]+$/;

export async function drawDesign(db: SupabaseClient, opts: { layout: Layout; artPath: string | null; size: SizePreset; max: number; grow?: boolean; headers?: Record<string, string> }) {
  const dataUrl = async (path: string | null | undefined) => {
    if (!path || !PATH.test(path)) return null;
    const { data: file } = await db.storage.from("creatives").download(path);
    return file ? `data:${file.type || "image/png"};base64,${Buffer.from(await file.arrayBuffer()).toString("base64")}` : null;
  };
  const layout = forSize(opts.layout, opts.size.id);
  const [art, logo, kit] = await Promise.all([dataUrl(opts.artPath), dataUrl(layout.logo), kitFonts(db, [layout.font?.heading, layout.font?.body])]);
  const fonts = { heading: kit.family.get(layout.font?.heading ?? "") ?? null, body: kit.family.get(layout.font?.body ?? "") ?? null };
  const { size } = opts;
  // Print sizes are thousands of px: the PNG is a preview, the PDF is the print file.
  const max = opts.max || (size.print ? 2400 : 0);
  // `grow` (previews): small sizes like 300×250 are drawn larger so they stay sharp on screen.
  const long = Math.max(size.w, size.h);
  const scale = max && (long > max || opts.grow) ? max / long : 1;
  const w = Math.round(size.w * scale), h = Math.round(size.h * scale);
  return new ImageResponse(<CreativeImage layout={layout} art={art} logo={logo} fonts={fonts} w={w} h={h} inset={printInset(size, scale)} />, {
    width: w, height: h, fonts: [...(await creativeFonts()), ...kit.entries], headers: opts.headers,
  });
}
