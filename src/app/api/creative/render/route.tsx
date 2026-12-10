import { createClient } from "@/lib/supabase/server";
import { drawDesign } from "@/lib/creative/draw";
import { sizeById } from "@/lib/creative/sizes";
import { layoutSchema, type Layout } from "@/lib/creative/layout";

// GET  /api/creative/render?v=<version id>&size=<preset>[&max=<px>][&download]
//      Draws a saved version at one size as a PNG.
// POST /api/creative/render  { layout, art, size, max }
//      Draws an unsaved edit (the editor's live preview).
// The signed-in user's client reads the version and the files, so RLS decides
// who can see them. `max` shrinks it (the layout scales with the size).

const ID = /^[0-9a-f-]{36}$/;
const PATH = /^(?:redial|ws\/[0-9a-f-]{36})\/[\w./-]+$/;
const clampMax = (n: unknown) => Math.min(Math.max(Number(n) || 0, 0), 2400);

export async function GET(req: Request) {
  const url = new URL(req.url);
  const v = url.searchParams.get("v") ?? "";
  const size = sizeById(url.searchParams.get("size") ?? "");
  if (!ID.test(v) || !size) return new Response("Not found", { status: 404 });

  const db = await createClient();
  const { data: version } = await db.from("creative_versions").select("layout, art").eq("id", v).maybeSingle();
  if (!version) return new Response("Not found", { status: 404 });
  return drawDesign(db, {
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
  return drawDesign(db, { layout: layout.data, artPath: art, size, max: clampMax(body?.max), grow: true, headers: { "Cache-Control": "no-store" } });
}
