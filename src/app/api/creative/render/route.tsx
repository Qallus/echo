import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { CreativeImage } from "@/lib/creative/render";
import { sizeById, type SizePreset } from "@/lib/creative/sizes";
import { forSize, layoutSchema, type Layout } from "@/lib/creative/layout";

// GET  /api/creative/render?v=<version id>&size=<preset>[&max=<px>][&download]
//      Draws a saved version at one size as a PNG.
// POST /api/creative/render  { layout, art, size, max }
//      Draws an unsaved edit (the editor's live preview).
// The signed-in user's client reads the version and the files, so RLS decides
// who can see them. `max` shrinks it (the layout scales with the size).

const dir = join(process.cwd(), "public", "fonts", "creative");
const fonts = Promise.all([
  readFile(join(dir, "Geist-Regular.ttf")), readFile(join(dir, "Geist-Bold.ttf")), readFile(join(dir, "Geist-Black.ttf")),
]);

const ID = /^[0-9a-f-]{36}$/;
const PATH = /^redial\/[\w./-]+$/;
const clampMax = (n: unknown) => Math.min(Math.max(Number(n) || 0, 0), 2400);

async function draw(db: SupabaseClient, opts: { layout: Layout; artPath: string | null; size: SizePreset; max: number; grow?: boolean; headers?: Record<string, string> }) {
  const dataUrl = async (path: string | null | undefined) => {
    if (!path || !PATH.test(path)) return null;
    const { data: file } = await db.storage.from("creatives").download(path);
    return file ? `data:${file.type || "image/png"};base64,${Buffer.from(await file.arrayBuffer()).toString("base64")}` : null;
  };
  const layout = forSize(opts.layout, opts.size.id);
  const [art, logo] = await Promise.all([dataUrl(opts.artPath), dataUrl(layout.logo)]);
  const { size, max } = opts;
  // `grow` (previews): small sizes like 300×250 are drawn larger so they stay sharp on screen.
  const long = Math.max(size.w, size.h);
  const scale = max && (long > max || opts.grow) ? max / long : 1;
  const w = Math.round(size.w * scale), h = Math.round(size.h * scale);
  const [regular, bold, black] = await fonts;
  return new ImageResponse(<CreativeImage layout={layout} art={art} logo={logo} w={w} h={h} />, {
    width: w, height: h,
    fonts: [
      { name: "Geist", data: regular, weight: 400, style: "normal" },
      { name: "Geist", data: bold, weight: 700, style: "normal" },
      { name: "Geist", data: black, weight: 900, style: "normal" },
    ],
    headers: opts.headers,
  });
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const v = url.searchParams.get("v") ?? "";
  const size = sizeById(url.searchParams.get("size") ?? "");
  if (!ID.test(v) || !size) return new Response("Not found", { status: 404 });

  const db = await createClient();
  const { data: version } = await db.from("creative_versions").select("layout, art").eq("id", v).maybeSingle();
  if (!version) return new Response("Not found", { status: 404 });
  return draw(db, {
    layout: version.layout as Layout,
    artPath: (version.art as { path?: string } | null)?.path ?? null,
    size, max: clampMax(url.searchParams.get("max")),
    headers: {
      // A saved version never changes, so its picture can be cached.
      "Cache-Control": "private, max-age=3600",
      ...(url.searchParams.has("download") ? { "Content-Disposition": `attachment; filename="design-${size.id}-${size.w}x${size.h}.png"` } : {}),
    },
  });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { layout?: unknown; art?: unknown; size?: unknown; max?: unknown } | null;
  const layout = layoutSchema.safeParse(body?.layout);
  const size = sizeById(typeof body?.size === "string" ? body.size : "");
  const art = typeof body?.art === "string" && PATH.test(body.art) ? body.art : null;
  if (!layout.success || !size) return new Response("Bad request", { status: 400 });
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return new Response("Sign in", { status: 401 });
  return draw(db, { layout: layout.data, artPath: art, size, max: clampMax(body?.max), grow: true, headers: { "Cache-Control": "no-store" } });
}
