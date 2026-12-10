"use server";

import { revalidatePath } from "next/cache";
import { isUuid } from "@/lib/data";
import { cleanWebsite } from "@/lib/lead-gen/site";
import { createClient } from "@/lib/supabase/server";
import { z } from "zod";
import { readBrandGuide, type GuideProposal } from "./generate";
import { fillFromSite, kitFor, type KitRow } from "./kits";
import { inScope, requireDesign } from "./scope";
import type { KitTokens } from "./tokens";
import type { KitComponents, KitCopy, KitImagery } from "./types";

// Brand Kits' writes. Staff work on Redial's kits, everyone else on their
// own (scope.ts); RLS checks again.

type Result<T> = { ok: true; data: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : "Something went wrong." });
const HEX = /^#[0-9a-f]{6}$/i;
const COLS = "id, name, website, contact_id, logo_path, colors, voice, notes";

export type KitInput = {
  id?: string; name: string; website?: string | null; contactId?: string | null;
  colors?: Partial<Record<"bg" | "fg" | "accent" | "accentFg", string>>; voice?: string | null; notes?: string | null;
  tokens?: Partial<KitTokens>; components?: KitComponents; imagery?: KitImagery; copy?: KitCopy;
  /** A note for this version, e.g. "Imported Figma variables". */
  note?: string;
};

const hex = z.string().regex(/^#[0-9a-f]{6}$/i);
const short = (n: number) => z.string().trim().max(n);
const list = (items: number, len: number) => z.array(z.string().trim().min(1).max(len)).max(items);
const tokensSchema = z.object({
  color: z.record(z.string().max(80), hex).refine((o) => Object.keys(o).length <= 60, "Too many colors."),
  roles: z.object({ primary: hex.optional(), secondary: hex.optional(), accent: hex.optional(), background: hex.optional(), text: hex.optional() }),
  font: z.object({ heading: short(80).optional(), body: short(80).optional() }),
  radius: z.object({ button: z.number().min(0).max(999).optional(), card: z.number().min(0).max(999).optional() }),
  source: short(40).optional(),
}).partial();
const componentsSchema = z.object({ button: z.enum(["pill", "rounded", "square"]).optional(), uppercase: z.boolean().optional() });
const imagerySchema = z.object({ style: z.enum(["photo", "illustration", "3d", ""]).optional(), mood: short(300).optional(), use: list(12, 80).optional(), avoid: list(12, 80).optional() });
const copySchema = z.object({ taglines: list(10, 120).optional(), avoid: list(30, 40).optional() });

const SNAPSHOT = "name, website, logo_path, colors, voice, notes, tokens, fonts, components, imagery, copy, version";

// Keeps a copy of the kit as it is now, as its next version.
async function snapshot(db: Awaited<ReturnType<typeof createClient>>, id: string, note?: string) {
  const { data: kit } = await db.from("creative_brand_kits").select(SNAPSHOT).eq("id", id).single();
  if (!kit) return;
  const { data: last } = await db.from("creative_brand_kit_versions").select("version").eq("kit_id", id).order("version", { ascending: false }).limit(1).maybeSingle();
  const version = (last?.version ?? 0) + 1;
  const { version: _v, ...rest } = kit;
  void _v;
  await db.from("creative_brand_kit_versions").insert({ kit_id: id, version, snapshot: rest, note: note?.slice(0, 200) || null });
  await db.from("creative_brand_kits").update({ version }).eq("id", id);
}

export async function saveBrandKit(input: KitInput): Promise<Result<{ id: string }>> {
  const scope = await requireDesign("crm.manage");
  try {
    const name = input.name.trim().slice(0, 120);
    if (!name) return { ok: false, error: "Give the kit a name." };
    const colors = Object.fromEntries(Object.entries(input.colors ?? {}).filter(([k, v]) => ["bg", "fg", "accent", "accentFg"].includes(k) && typeof v === "string" && HEX.test(v)));
    const extra: Record<string, unknown> = {};
    for (const [key, schema, value] of [["tokens", tokensSchema, input.tokens], ["components", componentsSchema, input.components], ["imagery", imagerySchema, input.imagery], ["copy", copySchema, input.copy]] as const) {
      if (value === undefined) continue;
      const parsed = (schema as z.ZodType).safeParse(value);
      if (!parsed.success) return { ok: false, error: `Something in the ${key === "copy" ? "words" : key} isn't valid.` };
      extra[key] = parsed.data;
    }
    const row = {
      name, website: cleanWebsite(input.website), colors,
      contact_id: input.contactId && isUuid(input.contactId) ? input.contactId : null,
      voice: input.voice?.trim().slice(0, 4000) || null, notes: input.notes?.trim().slice(0, 4000) || null,
      ...extra,
    };
    const db = await createClient();
    const q = input.id && isUuid(input.id)
      ? db.from("creative_brand_kits").update(row).eq("id", input.id).select("id").single()
      : db.from("creative_brand_kits").insert({ ...row, workspace_id: scope.workspaceId }).select("id").single();
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    await snapshot(db, data.id, input.note);
    revalidatePath("/design/brand-kits");
    return { ok: true, data: { id: data.id } };
  } catch (e) {
    return fail(e);
  }
}

/** Reads the kit's website again for the logo, colors and facts it's missing. */
export async function fillKitFromWebsite(id: string): Promise<Result<{ read: boolean }>> {
  await requireDesign("crm.manage");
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
  await requireDesign("crm.manage");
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
  const scope = await requireDesign("crm.manage");
  try {
    const file = form.get("file");
    if (!isUuid(id) || !(file instanceof File)) return { ok: false, error: "Pick a file." };
    const ext = LOGO_TYPES[file.type];
    if (!ext) return { ok: false, error: "Use a PNG, JPG, WebP or SVG." };
    if (file.size > 900 * 1024) return { ok: false, error: "Keep logos under 900 KB." };
    const bytes = Buffer.from(await file.arrayBuffer());
    if (ext === "svg" && /<script|on\w+\s*=|javascript:/i.test(bytes.toString("utf8"))) return { ok: false, error: "That SVG has scripts in it." };
    const db = await createClient();
    const path = `${scope.prefix}/kits/${id}/logo-${Date.now()}.${ext}`;
    const up = await db.storage.from("creatives").upload(path, bytes, { contentType: file.type });
    if (up.error) throw new Error(up.error.message);
    const { error } = await db.from("creative_brand_kits").update({ logo_path: path }).eq("id", id);
    if (error) { await db.storage.from("creatives").remove([path]); throw new Error(error.message); }
    await snapshot(db, id, "New logo");
    revalidatePath("/design/brand-kits");
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

export async function archiveBrandKits(ids: string[]): Promise<Result<null>> {
  await requireDesign("crm.manage");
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

export type KitVersionRow = { id: string; version: number; note: string | null; created_at: string };

export async function kitVersions(id: string): Promise<Result<KitVersionRow[]>> {
  await requireDesign("crm.view");
  try {
    if (!isUuid(id)) return { ok: false, error: "Not found." };
    const db = await createClient();
    const { data, error } = await db.from("creative_brand_kit_versions").select("id, version, note, created_at").eq("kit_id", id).order("version", { ascending: false }).limit(50);
    if (error) throw new Error(error.message);
    return { ok: true, data: (data ?? []) as KitVersionRow[] };
  } catch (e) {
    return fail(e);
  }
}

/** Puts a kit back the way it was at a saved version (kept as a new version). */
export async function restoreKitVersion(id: string, versionId: string): Promise<Result<null>> {
  await requireDesign("crm.manage");
  try {
    if (!isUuid(id) || !isUuid(versionId)) return { ok: false, error: "Not found." };
    const db = await createClient();
    const { data: v } = await db.from("creative_brand_kit_versions").select("version, snapshot").eq("id", versionId).eq("kit_id", id).maybeSingle();
    if (!v) return { ok: false, error: "Not found." };
    const s = v.snapshot as Record<string, unknown>;
    const keep = ["name", "website", "logo_path", "colors", "voice", "notes", "tokens", "fonts", "components", "imagery", "copy"];
    const { error } = await db.from("creative_brand_kits").update(Object.fromEntries(keep.filter((k) => k in s).map((k) => [k, s[k]]))).eq("id", id);
    if (error) throw new Error(error.message);
    await snapshot(db, id, `Restored version ${v.version}`);
    revalidatePath("/design/brand-kits");
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

/** One kit is the house style (Redial's for staff, your own otherwise). */
export async function setDefaultKit(id: string, on: boolean): Promise<Result<null>> {
  const scope = await requireDesign("crm.manage");
  try {
    if (!isUuid(id)) return { ok: false, error: "Not found." };
    const db = await createClient();
    if (on) {
      const { error: off } = await inScope(db.from("creative_brand_kits").update({ is_default: false }), scope).eq("is_default", true).neq("id", id);
      if (off) throw new Error(off.message);
    }
    const { error } = await db.from("creative_brand_kits").update({ is_default: on }).eq("id", id);
    if (error) throw new Error(error.message);
    revalidatePath("/design/brand-kits");
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

const FONT_EXT: Record<string, string> = { ttf: "font/ttf", otf: "font/otf", woff: "font/woff" };

/** A heading or body font file for designs. The person confirms they're
 *  licensed to use it. (WOFF2 can't be drawn, so it isn't accepted.) */
export async function uploadKitFont(id: string, role: "heading" | "body", form: FormData): Promise<Result<null>> {
  const scope = await requireDesign("crm.manage");
  try {
    const file = form.get("file");
    if (!isUuid(id) || !(file instanceof File) || !["heading", "body"].includes(role)) return { ok: false, error: "Pick a file." };
    if (form.get("licensed") !== "yes") return { ok: false, error: "Confirm you're licensed to use this font." };
    const ext = file.name.toLowerCase().split(".").pop() ?? "";
    if (ext === "woff2") return { ok: false, error: "WOFF2 can't be used for pictures. Upload the TTF, OTF or WOFF file." };
    if (!FONT_EXT[ext]) return { ok: false, error: "Use a TTF, OTF or WOFF font file." };
    if (file.size > 900 * 1024) return { ok: false, error: "Keep font files under 900 KB." };
    const family = String(form.get("family") ?? "").trim().slice(0, 80) || file.name.replace(/\.[^.]+$/, "").slice(0, 80);
    const db = await createClient();
    const { data: kit } = await db.from("creative_brand_kits").select("fonts").eq("id", id).maybeSingle();
    if (!kit) return { ok: false, error: "Not found." };
    const path = `${scope.prefix}/kits/${id}/font-${role}-${Date.now()}.${ext}`;
    const up = await db.storage.from("creatives").upload(path, Buffer.from(await file.arrayBuffer()), { contentType: FONT_EXT[ext] });
    if (up.error) throw new Error(up.error.message);
    const fonts = { ...(kit.fonts as Record<string, unknown>), [role]: { family, path }, licensed: true };
    const { error } = await db.from("creative_brand_kits").update({ fonts }).eq("id", id);
    if (error) { await db.storage.from("creatives").remove([path]); throw new Error(error.message); }
    await snapshot(db, id, `${role === "heading" ? "Heading" : "Body"} font: ${family}`);
    revalidatePath("/design/brand-kits");
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

export async function removeKitFont(id: string, role: "heading" | "body"): Promise<Result<null>> {
  await requireDesign("crm.manage");
  try {
    if (!isUuid(id) || !["heading", "body"].includes(role)) return { ok: false, error: "Not found." };
    const db = await createClient();
    const { data: kit } = await db.from("creative_brand_kits").select("fonts").eq("id", id).maybeSingle();
    if (!kit) return { ok: false, error: "Not found." };
    const fonts = { ...(kit.fonts as Record<string, unknown>), [role]: null };
    const { error } = await db.from("creative_brand_kits").update({ fonts }).eq("id", id);
    if (error) throw new Error(error.message);
    await snapshot(db, id, `Removed the ${role} font`);
    revalidatePath("/design/brand-kits");
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

/** Reads a brand guide (PDF or screenshots already uploaded to the kit's
 *  folder) and proposes tokens, imagery and words. Nothing is saved: the
 *  person checks it and saves. */
export async function readKitGuide(id: string, paths: string[]): Promise<Result<GuideProposal>> {
  const scope = await requireDesign("crm.manage");
  try {
    if (!isUuid(id)) return { ok: false, error: "Not found." };
    const ok = new RegExp(`^${scope.prefix}/kits/${id}/guide-[0-9a-f-]{36}\\.(jpg|pdf)$`);
    const list = [...new Set(paths)].filter((p) => ok.test(p)).slice(0, 6);
    if (!list.length) return { ok: false, error: "Add the brand guide first." };
    const db = await createClient();
    const files: { bytes: Uint8Array; mime: string }[] = [];
    for (const path of list) {
      const { data } = await db.storage.from("creatives").download(path);
      if (data && data.size <= 10 * 1024 * 1024) files.push({ bytes: new Uint8Array(await data.arrayBuffer()), mime: path.endsWith(".pdf") ? "application/pdf" : "image/jpeg" });
    }
    if (!files.length) return { ok: false, error: "The guide couldn't be read. Upload it again." };
    return { ok: true, data: await readBrandGuide(db, files) };
  } catch (e) {
    return fail(e);
  }
}
