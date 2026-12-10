"use server";

import { revalidatePath } from "next/cache";
import { isUuid } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { makeArt } from "./generate";
import { canvasById, type MockupSpec } from "./mockup-options";
import { drawMockup, SCENE_PATH } from "./mockup-server";
import { requireDesign } from "./scope";

// Mockups' writes. Staff work on Redial's designs, everyone else on their own
// (scope.ts); RLS checks again.

type Result<T> = { ok: true; data: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : "Something went wrong." });

/** Draws the mockup at full size and keeps it with the design. */
export async function saveMockup(spec: MockupSpec): Promise<Result<{ path: string }>> {
  const scope = await requireDesign("crm.manage");
  try {
    if (!isUuid(spec.creativeId)) return { ok: false, error: "Not found." };
    if (spec.scene && !SCENE_PATH.test(spec.scene)) return { ok: false, error: "That scene isn't available." };
    const db = await createClient();
    const img = await drawMockup(db, spec);
    if (!img) return { ok: false, error: "Pick a design with a saved version." };
    const bytes = new Uint8Array(await img.arrayBuffer());
    const path = `${scope.prefix}/${spec.creativeId}/mockup-${spec.frame}-${Date.now()}.png`;
    const up = await db.storage.from("creatives").upload(path, bytes, { contentType: "image/png", upsert: false });
    if (up.error) throw new Error(up.error.message);
    const canvas = canvasById(spec.canvas)!;
    const { error } = await db.from("creative_assets").insert({
      creative_id: spec.creativeId, kind: "mockup", path, mime: "image/png", width: canvas.w, height: canvas.h, bytes: bytes.byteLength,
      meta: { role: "mockup", frame: spec.frame, bg: spec.bg, canvas: spec.canvas, scene: spec.scene ?? null, ui: spec.ui !== false },
    });
    if (error) {
      await db.storage.from("creatives").remove([path]);
      throw new Error(error.message);
    }
    revalidatePath("/design/mockups");
    return { ok: true, data: { path } };
  } catch (e) {
    return fail(e);
  }
}

/** Paints a backdrop scene (one AI image), kept for any design to reuse. */
export async function paintScene(creativeId: string, prompt: string, canvas: string): Promise<Result<{ path: string }>> {
  const scope = await requireDesign("crm.manage");
  try {
    const text = prompt.trim().slice(0, 600);
    if (!isUuid(creativeId)) return { ok: false, error: "Pick a design first." };
    if (text.length < 5) return { ok: false, error: "Describe the scene first." };
    const c = canvasById(canvas);
    const shape = !c || c.w > c.h * 1.2 ? "landscape" : c.h > c.w * 1.2 ? "portrait" : "square";
    const db = await createClient();
    const art = await makeArt(db, `${text}. An empty backdrop for product photos: nothing in the middle of the frame, a clear surface or space in the center, soft natural light.`, shape);
    const ext = art.mime.includes("jpeg") ? "jpg" : art.mime.includes("webp") ? "webp" : "png";
    const path = `${scope.prefix}/scenes/${crypto.randomUUID()}.${ext}`;
    const up = await db.storage.from("creatives").upload(path, art.bytes, { contentType: art.mime, upsert: false });
    if (up.error) throw new Error(up.error.message);
    await db.from("creative_assets").insert({ creative_id: creativeId, kind: "mockup", path, mime: art.mime, bytes: art.bytes.byteLength, meta: { role: "scene", prompt: text } });
    revalidatePath("/design/mockups");
    return { ok: true, data: { path } };
  } catch (e) {
    return fail(e);
  }
}
