import { createClient } from "@/lib/supabase/server";
import { drawDesign } from "@/lib/creative/draw";
import type { Layout } from "@/lib/creative/layout";
import { sizeById } from "@/lib/creative/sizes";
import { zip } from "@/lib/zip";

// GET /api/creative/zip?ids=<design>,<design>,...&size=<preset>
// Every design's current version as a PNG, in one .zip (up to 30 designs).
// A design without that size uses its first size. RLS decides what's read.

const ID = /^[0-9a-f-]{36}$/;
const safe = (s: string) => s.replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70) || "design";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const ids = [...new Set((url.searchParams.get("ids") ?? "").split(",").filter((id) => ID.test(id)))].slice(0, 30);
  const want = url.searchParams.get("size") ?? "";
  if (!ids.length) return new Response("Not found", { status: 404 });

  const db = await createClient();
  const { data: designs } = await db.from("creatives").select("id, title, sizes, current_version_id").in("id", ids);
  const list = (designs ?? []).filter((d) => d.current_version_id);
  if (!list.length) return new Response("Not found", { status: 404 });
  const { data: versions } = await db.from("creative_versions").select("id, layout, art").in("id", list.map((d) => d.current_version_id!));
  const byId = new Map((versions ?? []).map((v) => [v.id, v]));

  const files: { name: string; data: Uint8Array }[] = [];
  const names = new Set<string>();
  // A few at a time: each picture is drawn on the server.
  for (let i = 0; i < list.length; i += 3) {
    const drawn = await Promise.all(list.slice(i, i + 3).map(async (d) => {
      const v = byId.get(d.current_version_id!);
      const size = sizeById((d.sizes as string[]).includes(want) ? want : (d.sizes as string[])[0]);
      if (!v || !size) return null;
      const img = await drawDesign(db, { layout: v.layout as Layout, artPath: (v.art as { path?: string } | null)?.path ?? null, size, max: 0 });
      return { name: `${safe(d.title)}-${size.id}`, data: new Uint8Array(await img.arrayBuffer()) };
    }));
    for (const f of drawn) {
      if (!f?.data.length) continue;
      let name = `${f.name}.png`;
      for (let n = 2; names.has(name); n++) name = `${f.name}-${n}.png`;
      names.add(name);
      files.push({ name, data: f.data });
    }
  }
  if (!files.length) return new Response("Not found", { status: 404 });
  return new Response(zip(files) as BodyInit, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="designs-${want || "pictures"}.zip"`,
      "Cache-Control": "private, no-store",
    },
  });
}
