import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isUuid } from "@/lib/data";
import { drawDesign } from "./draw";
import type { Layout } from "./layout";
import { filesPrefix } from "./scope";
import { sizeById } from "./sizes";

// Public copies of a design's picture (the 'creative-share' bucket), made only
// when it's shared or sent, one per version and size. Shared by the Send
// sheet (send-actions.ts) and the connector. RLS checks the caller.

const BUCKET = "creative-share";

export type Design = { id: string; workspace_id: string | null; title: string; status: string; sizes: string[]; current_version_id: string | null; contact_id: string | null };

export async function design(db: SupabaseClient, id: string): Promise<Design> {
  if (!isUuid(id)) throw new Error("Design not found.");
  const { data } = await db.from("creatives").select("id, workspace_id, title, status, sizes, current_version_id, contact_id").eq("id", id).maybeSingle();
  if (!data) throw new Error("Design not found.");
  if (!data.current_version_id) throw new Error("Save the design first.");
  return data as Design;
}

export const needApproved = (d: Design) => { if (d.status !== "approved" && d.status !== "sent") throw new Error("Approve the design first. Only approved designs go out to people."); };

/** The public URL of the design's current version (or another of its saved
 *  versions, for an A/B test) at one size, made once. */
export async function publicCopy(db: SupabaseClient, d: Design, sizeId: string, versionId: string = d.current_version_id!): Promise<string> {
  const size = sizeById(sizeId);
  if (!size || !d.sizes.includes(sizeId)) throw new Error("Pick one of the design's sizes.");
  const { data: had } = await db.from("creative_assets").select("meta").eq("creative_id", d.id).eq("version_id", versionId)
    .eq("kind", "share").eq("size", sizeId).limit(1).maybeSingle();
  const url = (had?.meta as { url?: string } | null)?.url;
  if (url) return url;

  const { data: v } = await db.from("creative_versions").select("layout, art").eq("id", versionId).eq("creative_id", d.id).maybeSingle();
  if (!v) throw new Error("Design not found.");
  // 1600px on the long side keeps MMS under carrier limits and is plenty for social and email.
  const img = await drawDesign(db, { layout: v.layout as Layout, artPath: (v.art as { path?: string } | null)?.path ?? null, size, max: Math.max(size.w, size.h) > 1600 ? 1600 : 0 });
  const bytes = new Uint8Array(await img.arrayBuffer());
  if (!bytes.length) throw new Error("The picture couldn't be drawn.");
  const path = `${filesPrefix(d.workspace_id)}/${d.id}/${randomUUID()}.png`;
  const { error: up } = await db.storage.from(BUCKET).upload(path, bytes, { contentType: "image/png" });
  if (up) throw new Error(up.message);
  const publicUrl = db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  const { error } = await db.from("creative_assets").insert({
    creative_id: d.id, version_id: versionId, kind: "share", size: sizeId, path: `${BUCKET}/${path}`, mime: "image/png",
    bytes: bytes.length, meta: { bucket: BUCKET, url: publicUrl },
  });
  if (error) throw new Error(error.message);
  return publicUrl;
}

