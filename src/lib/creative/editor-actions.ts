"use server";

import { revalidatePath } from "next/cache";
import { isUuid } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { editLayout, improveIdea, makeArt, type LayoutEdit } from "./generate";
import { layoutSchema, type Layout } from "./layout";
import { kitLook } from "./kit-look";
import { kitById } from "./kits";
import { requireDesign } from "./scope";
import { imageSize, printChecks, type PrintIssue } from "./print";
import { artShape, sizeById } from "./sizes";
import type { KitImagery } from "./types";

// The editor's writes (/design/[id]). Staff edit Redial's designs, everyone
// else their own (scope.ts); RLS checks again. A saved version never changes: each save adds a new one.

type Result<T> = { ok: true; data: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : "Something went wrong." });

export type Art = { path: string | null; prompt: string; provider?: string; model?: string };

const artOk = (prefix: string, id: string, a: Art) => a.path === null || (a.path.startsWith(`${prefix}/${id}/`) && /^[\w./-]+$/.test(a.path));
const refresh = (id: string) => { revalidatePath("/design"); revalidatePath(`/design/${id}`); };

/** Saves the editor's draft as a new version and makes it the current one.
 *  An approved design goes back to draft until it's approved again. */
export async function saveVersion(creativeId: string, draft: { layout: Layout; art: Art; label?: string }): Promise<Result<{ versionId: string }>> {
  const scope = await requireDesign("crm.manage");
  try {
    if (!isUuid(creativeId)) return { ok: false, error: "Not found." };
    const layout = layoutSchema.safeParse(draft.layout);
    if (!layout.success) return { ok: false, error: "Something in the layout isn't valid." };
    if (!artOk(scope.prefix, creativeId, draft.art)) return { ok: false, error: "That picture isn't part of this design." };
    const db = await createClient();
    const { data: c } = await db.from("creatives").select("id, status").eq("id", creativeId).maybeSingle();
    if (!c) return { ok: false, error: "Not found." };
    const { count } = await db.from("creative_versions").select("id", { count: "exact", head: true }).eq("creative_id", creativeId);
    const label = draft.label?.trim().slice(0, 80) || `Edit ${(count ?? 0) + 1}`;
    const art = { path: draft.art.path, prompt: draft.art.prompt.slice(0, 900), provider: draft.art.provider, model: draft.art.model };
    const { data: v, error } = await db.from("creative_versions").insert({ creative_id: creativeId, label, layout: layout.data, art }).select("id").single();
    if (error) throw new Error(error.message);
    const { error: upErr } = await db.from("creatives")
      .update({ current_version_id: v.id, cover_path: art.path, ...(c.status === "approved" || c.status === "sent" ? { status: "draft" } : {}) })
      .eq("id", creativeId);
    if (upErr) throw new Error(upErr.message);
    refresh(creativeId);
    return { ok: true, data: { versionId: v.id } };
  } catch (e) {
    return fail(e);
  }
}

/** Paints a new picture for the design (one image generation). Not saved
 *  into a version until the editor saves. */
export async function paintArt(creativeId: string, prompt: string): Promise<Result<Art>> {
  const scope = await requireDesign("crm.manage");
  try {
    const text = prompt.trim().slice(0, 900);
    if (!isUuid(creativeId)) return { ok: false, error: "Not found." };
    if (text.length < 5) return { ok: false, error: "Describe the picture first." };
    const db = await createClient();
    const { data: c } = await db.from("creatives").select("id, sizes, brief").eq("id", creativeId).maybeSingle();
    if (!c) return { ok: false, error: "Not found." };
    const art = await makeArt(db, text, artShape(c.sizes), (c.brief as { imagery?: KitImagery | null } | null)?.imagery);
    const ext = art.mime.includes("jpeg") ? "jpg" : art.mime.includes("webp") ? "webp" : "png";
    const path = `${scope.prefix}/${creativeId}/art-edit-${Date.now()}.${ext}`;
    const up = await db.storage.from("creatives").upload(path, art.bytes, { contentType: art.mime, upsert: false });
    if (up.error) throw new Error(up.error.message);
    await db.from("creative_assets").insert({ creative_id: creativeId, kind: "art", path, mime: art.mime, bytes: art.bytes.byteLength });
    return { ok: true, data: { path, prompt: text, provider: art.provider, model: art.model } };
  } catch (e) {
    return fail(e);
  }
}

/** "Make the headline bigger", "Spanish version": the AI returns the changed
 *  layout (and a new picture description if the picture should change). */
export async function chatEdit(creativeId: string, layout: Layout, artPrompt: string, request: string): Promise<Result<LayoutEdit>> {
  await requireDesign("crm.manage");
  try {
    const ask = request.trim().slice(0, 1000);
    if (!isUuid(creativeId) || ask.length < 2) return { ok: false, error: "Say what to change." };
    const parsed = layoutSchema.safeParse(layout);
    if (!parsed.success) return { ok: false, error: "Something in the layout isn't valid." };
    const db = await createClient();
    return { ok: true, data: await editLayout(db, parsed.data, artPrompt.slice(0, 900), ask) };
  } catch (e) {
    return fail(e);
  }
}

/** Approve locks in the current version for sending; un-approve goes back to draft. */
export async function setApproved(creativeId: string, approved: boolean): Promise<Result<null>> {
  await requireDesign("crm.manage");
  try {
    if (!isUuid(creativeId)) return { ok: false, error: "Not found." };
    const db = await createClient();
    const { data: c } = await db.from("creatives").select("current_version_id").eq("id", creativeId).maybeSingle();
    if (!c) return { ok: false, error: "Not found." };
    if (approved && !c.current_version_id) return { ok: false, error: "Save a version first." };
    const { error } = await db.from("creatives").update({ status: approved ? "approved" : "draft" }).eq("id", creativeId);
    if (error) throw new Error(error.message);
    refresh(creativeId);
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

export async function renameCreative(creativeId: string, title: string): Promise<Result<null>> {
  await requireDesign("crm.manage");
  try {
    const t = title.trim().slice(0, 120);
    if (!isUuid(creativeId) || !t) return { ok: false, error: "Give it a name." };
    const db = await createClient();
    const { error } = await db.from("creatives").update({ title: t }).eq("id", creativeId);
    if (error) throw new Error(error.message);
    refresh(creativeId);
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

/** New Design's "Improve my idea". */
export async function improvePrompt(idea: string): Promise<Result<string>> {
  await requireDesign("crm.manage");
  try {
    const text = idea.trim().slice(0, 8000);
    if (text.length < 5) return { ok: false, error: "Write a few words first." };
    const db = await createClient();
    return { ok: true, data: await improveIdea(db, text) };
  } catch (e) {
    return fail(e);
  }
}

/** Uses another brand kit for this design (e.g. an agency's house style for
 *  a client). New pictures follow its imagery rules; the editor applies its
 *  colors, logo and fonts to the layout, saved with the next Save. */
export async function setCreativeKit(creativeId: string, kitId: string | null): Promise<Result<null>> {
  await requireDesign("crm.manage");
  try {
    if (!isUuid(creativeId) || (kitId !== null && !isUuid(kitId))) return { ok: false, error: "Not found." };
    const db = await createClient();
    const { data: c } = await db.from("creatives").select("id, brief").eq("id", creativeId).maybeSingle();
    if (!c) return { ok: false, error: "Not found." };
    const kit = kitId ? await kitById(db, kitId) : null;
    if (kitId && !kit) return { ok: false, error: "That brand kit wasn't found." };
    const look = kit ? kitLook(kit) : null;
    const old = (c.brief ?? {}) as Record<string, unknown>;
    const brief = { ...old, logo: look?.logo ?? old.logo ?? null, font: look?.font ?? null, look: look?.style ?? null, imagery: kit?.imagery ?? null };
    const { error } = await db.from("creatives").update({ brand_kit_id: kit?.id ?? null, brief }).eq("id", creativeId);
    if (error) throw new Error(error.message);
    refresh(creativeId);
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

/** Print checks for one print size of the editor's draft (picture sharpness,
 *  small type, sign contrast). */
export async function checkPrint(creativeId: string, layout: Layout, artPath: string | null, sizeId: string): Promise<Result<PrintIssue[]>> {
  const scope = await requireDesign("crm.view");
  try {
    const size = sizeById(sizeId);
    const parsed = layoutSchema.safeParse(layout);
    if (!isUuid(creativeId) || !size?.print || !parsed.success) return { ok: false, error: "Not found." };
    if (artPath && !artOk(scope.prefix, creativeId, { path: artPath, prompt: "" })) return { ok: false, error: "That picture isn't part of this design." };
    const db = await createClient();
    let artSize: { w: number; h: number } | null = null;
    if (artPath) {
      const { data } = await db.storage.from("creatives").download(artPath);
      if (data) artSize = imageSize(new Uint8Array(await data.slice(0, 64 * 1024).arrayBuffer()));
    }
    return { ok: true, data: printChecks(parsed.data, artSize, size) };
  } catch (e) {
    return fail(e);
  }
}

/** Adds a size (digital or print) to a design. Drawing it costs nothing. */
export async function addCreativeSize(creativeId: string, sizeId: string): Promise<Result<null>> {
  await requireDesign("crm.manage");
  try {
    if (!isUuid(creativeId) || !sizeById(sizeId)) return { ok: false, error: "Not found." };
    const db = await createClient();
    const { data: c } = await db.from("creatives").select("sizes").eq("id", creativeId).maybeSingle();
    if (!c) return { ok: false, error: "Not found." };
    const sizes = [...new Set([...(c.sizes as string[]), sizeId])];
    if (sizes.length > 30) return { ok: false, error: "A design can have up to 30 sizes." };
    const { error } = await db.from("creatives").update({ sizes }).eq("id", creativeId);
    if (error) throw new Error(error.message);
    refresh(creativeId);
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}
