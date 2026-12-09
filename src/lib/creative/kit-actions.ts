"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/admin/guard";
import { isUuid } from "@/lib/data";
import { cleanWebsite } from "@/lib/lead-gen/site";
import { createClient } from "@/lib/supabase/server";
import { fillFromSite, kitFor, type KitRow } from "./kits";

// Brand Kits' writes. Staff only while Design is built; RLS checks again.

type Result<T> = { ok: true; data: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : "Something went wrong." });
const HEX = /^#[0-9a-f]{6}$/i;
const COLS = "id, name, website, contact_id, logo_path, colors, voice, notes";

export type KitInput = {
  id?: string; name: string; website?: string | null; contactId?: string | null;
  colors?: Partial<Record<"bg" | "fg" | "accent" | "accentFg", string>>; voice?: string | null; notes?: string | null;
};

export async function saveBrandKit(input: KitInput): Promise<Result<{ id: string }>> {
  await requireStaff("crm.manage");
  try {
    const name = input.name.trim().slice(0, 120);
    if (!name) return { ok: false, error: "Give the kit a name." };
    const colors = Object.fromEntries(Object.entries(input.colors ?? {}).filter(([k, v]) => ["bg", "fg", "accent", "accentFg"].includes(k) && typeof v === "string" && HEX.test(v)));
    const row = {
      name, website: cleanWebsite(input.website), colors,
      contact_id: input.contactId && isUuid(input.contactId) ? input.contactId : null,
      voice: input.voice?.trim().slice(0, 4000) || null, notes: input.notes?.trim().slice(0, 4000) || null,
    };
    const db = await createClient();
    const q = input.id && isUuid(input.id)
      ? db.from("creative_brand_kits").update(row).eq("id", input.id).select("id").single()
      : db.from("creative_brand_kits").insert(row).select("id").single();
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    revalidatePath("/design/brand-kits");
    return { ok: true, data: { id: data.id } };
  } catch (e) {
    return fail(e);
  }
}

/** Reads the kit's website again for the logo, colors and facts it's missing. */
export async function fillKitFromWebsite(id: string): Promise<Result<{ read: boolean }>> {
  await requireStaff("crm.manage");
  try {
    if (!isUuid(id)) return { ok: false, error: "Not found." };
    const db = await createClient();
    const { data: kit } = await db.from("creative_brand_kits").select(COLS).eq("id", id).maybeSingle();
    if (!kit) return { ok: false, error: "Not found." };
    if (!kit.website) return { ok: false, error: "Add the website first." };
    const r = await fillFromSite(db, kit as KitRow);
    revalidatePath("/design/brand-kits");
    return r.read ? { ok: true, data: { read: true } } : { ok: false, error: "That website couldn't be read." };
  } catch (e) {
    return fail(e);
  }
}

/** Makes (or finds) the kit for a business in the New Design picker. */
export async function kitForBusiness(b: { name: string; website: string | null; contactId: string | null }): Promise<Result<{ id: string }>> {
  await requireStaff("crm.manage");
  try {
    const db = await createClient();
    const kit = await kitFor(db, { name: b.name, website: b.website, contactId: b.contactId && isUuid(b.contactId) ? b.contactId : null });
    revalidatePath("/design/brand-kits");
    return { ok: true, data: { id: kit.id } };
  } catch (e) {
    return fail(e);
  }
}

const LOGO_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/svg+xml": "svg" };

export async function uploadKitLogo(id: string, form: FormData): Promise<Result<null>> {
  await requireStaff("crm.manage");
  try {
    const file = form.get("file");
    if (!isUuid(id) || !(file instanceof File)) return { ok: false, error: "Pick a file." };
    const ext = LOGO_TYPES[file.type];
    if (!ext) return { ok: false, error: "Use a PNG, JPG, WebP or SVG." };
    if (file.size > 900 * 1024) return { ok: false, error: "Keep logos under 900 KB." };
    const bytes = Buffer.from(await file.arrayBuffer());
    if (ext === "svg" && /<script|on\w+\s*=|javascript:/i.test(bytes.toString("utf8"))) return { ok: false, error: "That SVG has scripts in it." };
    const db = await createClient();
    const path = `redial/kits/${id}/logo-${Date.now()}.${ext}`;
    const up = await db.storage.from("creatives").upload(path, bytes, { contentType: file.type });
    if (up.error) throw new Error(up.error.message);
    const { error } = await db.from("creative_brand_kits").update({ logo_path: path }).eq("id", id);
    if (error) { await db.storage.from("creatives").remove([path]); throw new Error(error.message); }
    revalidatePath("/design/brand-kits");
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

export async function archiveBrandKits(ids: string[]): Promise<Result<null>> {
  await requireStaff("crm.manage");
  try {
    const list = ids.filter(isUuid);
    if (!list.length) return { ok: true, data: null };
    const db = await createClient();
    const { error } = await db.from("creative_brand_kits").update({ archived_at: new Date().toISOString() }).in("id", list);
    if (error) throw new Error(error.message);
    revalidatePath("/design/brand-kits");
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}
