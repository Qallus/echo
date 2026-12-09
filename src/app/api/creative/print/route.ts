import { createClient } from "@/lib/supabase/server";
import type { Layout } from "@/lib/creative/layout";
import { loadDesign, printPdf } from "@/lib/creative/print";
import { sizeById } from "@/lib/creative/sizes";

// GET /api/creative/print?v=<version id>&size=<print preset>[&marks]
// The print-ready PDF of a saved version for Ctrl+P: real size with bleed,
// TrimBox and BleedBox set, optional crop marks. RLS decides who can read it.

export const runtime = "nodejs";
export const maxDuration = 120;

const ID = /^[0-9a-f-]{36}$/;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const v = url.searchParams.get("v") ?? "";
  const size = sizeById(url.searchParams.get("size") ?? "");
  if (!ID.test(v) || !size?.print) return new Response("Not found", { status: 404 });

  const db = await createClient();
  const { data: version, error } = await db.from("creative_versions").select("layout, art, creative_id").eq("id", v).maybeSingle();
  if (error) console.error("[print pdf]", error.message);
  if (!version) return new Response("Not found", { status: 404 });
  const { data: c } = await db.from("creatives").select("title").eq("id", version.creative_id).maybeSingle();
  const title = c?.title ?? "Design";
  try {
    const d = await loadDesign(db, version.layout as Layout, (version.art as { path?: string } | null)?.path ?? null, size.id);
    const pdf = await printPdf(d, size, { marks: url.searchParams.has("marks"), title });
    const name = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) || "design"}-${size.id}-${size.print.inW}x${size.print.inH}in.pdf`;
    return new Response(new Uint8Array(pdf), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "private, max-age=3600" },
    });
  } catch (e) {
    console.error("[print pdf]", e instanceof Error ? e.message : e);
    return new Response("The print file couldn't be made.", { status: 500 });
  }
}
