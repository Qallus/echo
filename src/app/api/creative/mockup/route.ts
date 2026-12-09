import { createClient } from "@/lib/supabase/server";
import { canvasById } from "@/lib/creative/mockup-options";
import { drawMockup, specFromQuery } from "@/lib/creative/mockup-server";

// GET /api/creative/mockup?d=<design>&frame=&bg=&canvas=[&scene=][&ui=0][&max=][&download]
// Draws a device mockup of a design as a PNG. RLS decides who can see it.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const spec = specFromQuery(url.searchParams);
  if (!spec) return new Response("Not found", { status: 404 });
  const max = Math.min(Math.max(Number(url.searchParams.get("max")) || 0, 0), 2400);
  const db = await createClient();
  const img = await drawMockup(db, spec, max);
  if (!img) return new Response("Not found", { status: 404 });
  const canvas = canvasById(spec.canvas)!;
  const headers = new Headers(img.headers);
  headers.set("Cache-Control", "private, max-age=60");
  if (url.searchParams.has("download")) headers.set("Content-Disposition", `attachment; filename="mockup-${spec.frame}-${canvas.w}x${canvas.h}.png"`);
  return new Response(img.body, { status: 200, headers });
}
