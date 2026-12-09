"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/admin/guard";
import { isUuid } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { makeArt, writeBrief } from "./generate";
import { STYLES, type Brief, type Layout } from "./layout";
import { artShape, sizeById } from "./sizes";
import { CREATIVE_TYPES } from "./types";

// Design's writes. Staff only while it's built (crm.manage); RLS checks again.

type Result<T> = { ok: true; data: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : "Something went wrong." });

export type StartInput = { type: string; sizes: string[]; prompt: string; style?: string | null };

/** Writes the brief and saves the design (no pictures yet). */
export async function startCreative(input: StartInput): Promise<Result<{ id: string; brief: Brief }>> {
  await requireStaff("crm.manage");
  try {
    const type = CREATIVE_TYPES.some((t) => t.id === input.type) ? input.type : "ad";
    const sizes = [...new Set(input.sizes)].filter((s) => sizeById(s)).slice(0, 20);
    const prompt = input.prompt.trim().slice(0, 8000);
    const style = STYLES.find((s) => s === input.style) ?? null;
    if (!sizes.length) return { ok: false, error: "Pick at least one size." };
    if (prompt.length < 5) return { ok: false, error: "Describe your idea first." };

    const db = await createClient();
    const brief = await writeBrief(db, { prompt, type, sizes, style });
    const { data, error } = await db.from("creatives")
      .insert({ title: brief.title || "Untitled design", type, sizes, prompt, source: "prompt", goal: "own", brief: { ...brief, style } })
      .select("id").single();
    if (error) throw new Error(error.message);
    return { ok: true, data: { id: data.id, brief } };
  } catch (e) {
    return fail(e);
  }
}

/** Paints variation `index` (0-2) of a design's brief and saves it as a version. */
export async function makeVariation(creativeId: string, index: number): Promise<Result<{ versionId: string; layout: Layout }>> {
  await requireStaff("crm.manage");
  try {
    if (!isUuid(creativeId) || ![0, 1, 2].includes(index)) return { ok: false, error: "Not found." };
    const db = await createClient();
    const { data: c } = await db.from("creatives").select("id, sizes, brief").eq("id", creativeId).maybeSingle();
    if (!c) return { ok: false, error: "Not found." };
    const brief = c.brief as Brief;
    const v = brief.variations?.[index];
    if (!v) return { ok: false, error: "That variation isn't in the brief." };

    const art = await makeArt(db, v.art, artShape(c.sizes));
    const ext = art.mime.includes("jpeg") ? "jpg" : art.mime.includes("webp") ? "webp" : "png";
    const path = `redial/${creativeId}/art-${index + 1}-${Date.now()}.${ext}`;
    const up = await db.storage.from("creatives").upload(path, art.bytes, { contentType: art.mime, upsert: false });
    if (up.error) throw new Error(up.error.message);

    const layout: Layout = { template: v.template, colors: v.colors ?? brief.colors, text: brief.text };
    const { data: version, error } = await db.from("creative_versions")
      .insert({ creative_id: creativeId, label: `Variation ${index + 1}`, layout, art: { path, prompt: v.art, provider: art.provider, model: art.model } })
      .select("id").single();
    if (error) {
      await db.storage.from("creatives").remove([path]);
      throw new Error(error.message);
    }
    await db.from("creative_assets").insert({ creative_id: creativeId, version_id: version.id, kind: "art", path, mime: art.mime, bytes: art.bytes.byteLength });
    return { ok: true, data: { versionId: version.id, layout } };
  } catch (e) {
    return fail(e);
  }
}

/** Keeps one variation as the design's current version. */
export async function chooseVariation(creativeId: string, versionId: string): Promise<Result<null>> {
  await requireStaff("crm.manage");
  try {
    if (!isUuid(creativeId) || !isUuid(versionId)) return { ok: false, error: "Not found." };
    const db = await createClient();
    const { data: v } = await db.from("creative_versions").select("id, art").eq("id", versionId).eq("creative_id", creativeId).maybeSingle();
    if (!v) return { ok: false, error: "Not found." };
    const { error } = await db.from("creatives").update({ current_version_id: v.id, cover_path: (v.art as { path?: string }).path ?? null }).eq("id", creativeId);
    if (error) throw new Error(error.message);
    revalidatePath("/design");
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}
