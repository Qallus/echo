import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isUuid } from "@/lib/data";
import { makeArt, writeBrief, type BriefInput } from "./generate";
import { kitLook } from "./kit-look";
import { checkDesign, designAccess } from "./limits";
import { filesPrefix, inScope, scopeFor } from "./scope";
import { defaultKit, kitById, kitFor, type KitRow } from "./kits";
import { STYLES, type Brief, type Layout } from "./layout";
import { artShape, sizeById } from "./sizes";
import { CREATIVE_TYPES, type KitImagery } from "./types";

// Making a design: the brief, its pictures and picking one. Shared by the web
// actions (actions.ts), the connector (mcp/tools/creatives.ts) and Ask Echo.
// The caller checks who may design (scope.ts); RLS checks again through `db`.
// Staff make Redial's own designs; everyone else makes their own.

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : "Something went wrong." });

export type StartInput = {
  type: string; sizes: string[]; prompt: string; style?: string | null;
  goal?: "own" | "their_business" | "pitch_redial"; businessKey?: string | null;
  /** Inspiration files already uploaded to <prefix>/inspiration/ (see inspiration-step). */
  inspiration?: string[]; recordingId?: string | null;
  /** A brand kit to use instead of the usual one (an agency's house style). */
  kitId?: string | null;
};

/** What the brief keeps from the kit for painting and drawing each variation. */
type BriefExtras = { logo?: string | null; font?: Layout["font"]; look?: Layout["style"] | null; imagery?: KitImagery | null };

const inspirationRule = (prefix: string) => new RegExp(`^${prefix}/inspiration/[0-9a-f-]{36}\\.(jpg|pdf)$`);
const MAX_FILES = 6;

// The uploads the model looks at. Only files in the inspiration folder.
async function inspirationFiles(db: SupabaseClient, paths: string[]) {
  const files: { path: string; bytes: Uint8Array; mime: string }[] = [];
  for (const path of paths) {
    const { data } = await db.storage.from("creatives").download(path);
    if (!data || data.size > 10 * 1024 * 1024) continue;
    files.push({ path, bytes: new Uint8Array(await data.arrayBuffer()), mime: path.endsWith(".pdf") ? "application/pdf" : "image/jpeg" });
  }
  return files;
}

// A recording's summary as plain notes for the brief (RLS: only ones you can open).
async function recordingNotes(db: SupabaseClient, id: string): Promise<string | null> {
  const [{ data: r }, { data: s }] = await Promise.all([
    db.from("recordings").select("title").eq("id", id).maybeSingle(),
    db.from("summaries").select("title, overview, key_points, sections").eq("recording_id", id).maybeSingle(),
  ]);
  if (!r || !s) return null;
  const points = (s.key_points as string[] | null) ?? [];
  const sections = (s.sections as { heading: string; bullets: string[] }[] | null) ?? [];
  const text = [
    `Title: ${s.title || r.title}`, s.overview,
    points.length ? `Key points:\n${points.map((p) => `- ${p}`).join("\n")}` : "",
    ...sections.map((x) => `${x.heading}:\n${x.bullets.map((b) => `- ${b}`).join("\n")}`),
  ].filter(Boolean).join("\n\n");
  return text.slice(0, 6000);
}

export type Biz = NonNullable<BriefInput["business"]> & { contactId: string | null };
const place = (...p: (string | null | undefined)[]) => p.filter(Boolean).join(", ") || null;

// The business behind a picker key, read with the user's client (RLS).
export async function business(db: SupabaseClient, key: string): Promise<Biz | null> {
  const [kind, id] = key.split(":");
  if (!id || !isUuid(id)) return null;
  if (kind === "c") {
    const { data: c } = await db.from("crm_contacts").select("id, first_name, last_name, company_name, website").eq("id", id).maybeSingle();
    const name = c && (c.company_name || [c.first_name, c.last_name].filter(Boolean).join(" "));
    return c && name ? { name, website: c.website, phone: null, address: null, category: null, contactId: c.id } : null;
  }
  if (kind === "p") {
    const { data: p } = await db.from("prospects").select("business_name, website, phone_e164, address, city, state, category").eq("id", id).maybeSingle();
    return p?.business_name ? { name: p.business_name, website: p.website, phone: p.phone_e164, address: place(p.address, p.city, p.state), category: p.category, contactId: null } : null;
  }
  if (kind === "g") {
    const { data: g } = await db.from("lead_gen_results").select("name, website, phone, address, city, state, category").eq("id", id).maybeSingle();
    return g ? { name: g.name, website: g.website, phone: g.phone, address: place(g.address, g.city, g.state), category: g.category, contactId: null } : null;
  }
  return null;
}

/** Writes the brief and saves the design (no pictures yet). */
export async function createDesign(db: SupabaseClient, input: StartInput): Promise<Result<{ id: string; brief: Brief }>> {
  try {
    await checkDesign(db, { newDesign: true });
    const scope = await scopeFor(db);
    const INSPIRATION = inspirationRule(scope.prefix);
    const type = CREATIVE_TYPES.some((t) => t.id === input.type) ? input.type : "ad";
    const sizes = [...new Set(input.sizes)].filter((s) => sizeById(s)).slice(0, 20);
    const prompt = input.prompt.trim().slice(0, 8000);
    const style = STYLES.find((s) => s === input.style) ?? null;
    const recordingId = input.recordingId && isUuid(input.recordingId) ? input.recordingId : null;
    const paths = [...new Set(input.inspiration ?? [])].filter((p) => INSPIRATION.test(p)).slice(0, MAX_FILES);
    if (!sizes.length) return { ok: false, error: "Pick at least one size." };
    if (prompt.length < 5 && !recordingId) return { ok: false, error: "Describe your idea first, or pick a recording." };

    // Designing for a CRM business is Redial's sales tool (staff); people make their own.
    const goal = scope.staff && (input.goal === "their_business" || input.goal === "pitch_redial") ? input.goal : "own";
    const biz = goal !== "own" && input.businessKey ? await business(db, input.businessKey) : null;
    if (goal !== "own" && !biz) return { ok: false, error: "Pick the business first." };
    // Their ad uses their brand kit (made from their website the first time);
    // Redial's own ads and pitches use the default kit. A picked kit wins.
    let kit: KitRow | null = input.kitId && isUuid(input.kitId) ? await kitById(db, input.kitId) : null;
    if (!kit) kit = biz && goal === "their_business" ? await kitFor(db, biz) : goal !== "their_business" ? await defaultKit(db, scope) : null;
    const look = kit ? kitLook(kit) : null;
    const recording = recordingId ? await recordingNotes(db, recordingId) : null;
    if (recordingId && !recording) return { ok: false, error: "That recording has no summary yet." };
    const files = await inspirationFiles(db, paths);
    const brief = await writeBrief(db, { prompt, type, sizes, style, goal, business: biz, kit, files, recording });
    if (look?.colors) {
      brief.colors = look.colors;
      brief.variations = brief.variations.map((v) => ({ ...v, colors: null }));
    }
    const extras: BriefExtras = { logo: look?.logo ?? null, font: look?.font, look: look?.style ?? null, imagery: kit?.imagery ?? null };
    const { data, error } = await db.from("creatives")
      .insert({
        workspace_id: scope.workspaceId, title: brief.title || "Untitled design", type, sizes, prompt, goal,
        source: recordingId ? "recording" : files.length ? "upload" : "prompt", recording_id: recordingId,
        contact_id: biz?.contactId ?? null, brand_kit_id: kit?.id ?? null,
        brief: { ...brief, ...extras, style, business: biz ? { name: biz.name, website: biz.website, key: input.businessKey } : null, inspiration: files.map((f) => f.path) },
      })
      .select("id").single();
    if (error) throw new Error(error.message);
    if (files.length) {
      await db.from("creative_assets").insert(files.map((f) => ({ creative_id: data.id, kind: "upload", path: f.path, mime: f.mime, bytes: f.bytes.byteLength })));
    }
    return { ok: true, data: { id: data.id, brief } };
  } catch (e) {
    return fail(e);
  }
}

/** Paints variation `index` (0-2) of a design's brief and saves it as a version. */
export async function paintVariation(db: SupabaseClient, creativeId: string, index: number): Promise<Result<{ versionId: string; layout: Layout }>> {
  try {
    if (!isUuid(creativeId) || ![0, 1, 2].includes(index)) return { ok: false, error: "Not found." };
    const { data: c } = await db.from("creatives").select("id, workspace_id, sizes, brief").eq("id", creativeId).maybeSingle();
    if (!c) return { ok: false, error: "Not found." };
    const brief = c.brief as Brief & BriefExtras;
    const v = brief.variations?.[index];
    if (!v) return { ok: false, error: "That variation isn't in the brief." };

    const art = await makeArt(db, v.art, artShape(c.sizes), brief.imagery);
    const ext = art.mime.includes("jpeg") ? "jpg" : art.mime.includes("webp") ? "webp" : "png";
    const path = `${filesPrefix(c.workspace_id)}/${creativeId}/art-${index + 1}-${Date.now()}.${ext}`;
    const up = await db.storage.from("creatives").upload(path, art.bytes, { contentType: art.mime, upsert: false });
    if (up.error) throw new Error(up.error.message);

    const layout: Layout = {
      template: v.template, colors: v.colors ?? brief.colors, text: brief.text, logo: brief.logo ?? null,
      ...(brief.font?.heading || brief.font?.body ? { font: brief.font } : {}),
      ...(brief.look && Object.keys(brief.look).length ? { style: brief.look } : {}),
    };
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

/** Keeps one version as the design's current one. */
export async function pickVersion(db: SupabaseClient, creativeId: string, versionId: string): Promise<Result<null>> {
  if (!isUuid(creativeId) || !isUuid(versionId)) return { ok: false, error: "Not found." };
  const { data: v } = await db.from("creative_versions").select("id, art").eq("id", versionId).eq("creative_id", creativeId).maybeSingle();
  if (!v) return { ok: false, error: "Not found." };
  const { error } = await db.from("creatives").update({ current_version_id: v.id, cover_path: (v.art as { path?: string }).path ?? null }).eq("id", creativeId);
  return error ? fail(new Error(error.message)) : { ok: true, data: null };
}

export type DesignRow = { id: string; title: string; type: string; status: string; sizes: string[]; business: string | null; updated_at: string; url: string };

/** The caller's designs (Redial's own for staff), newest first, for the connector and Ask Echo. */
export async function listDesigns(db: SupabaseClient, opts: { query?: string; status?: string; limit?: number }, url: (id: string) => string): Promise<DesignRow[]> {
  const scope = await scopeFor(db);
  let q = inScope(db.from("creatives").select("id, title, type, status, sizes, updated_at, biz:brief->business"), scope).order("updated_at", { ascending: false }).limit(Math.min(Math.max(opts.limit ?? 25, 1), 100));
  if (opts.status) q = q.eq("status", opts.status);
  else q = q.neq("status", "archived");
  const term = opts.query?.trim().replace(/[%_,()]/g, " ").slice(0, 80);
  if (term) q = q.or(`title.ilike.%${term}%,prompt.ilike.%${term}%`);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []).map((c) => ({
    id: c.id, title: c.title, type: c.type, status: c.status, sizes: c.sizes, updated_at: c.updated_at,
    business: (c.biz as { name?: string } | null)?.name ?? null, url: url(c.id),
  }));
}

/** A design with its pictures in one go: the brief, then `count` variations
 *  painted side by side; the first that works becomes the current version. */
export async function makeDesign(db: SupabaseClient, input: StartInput, count: number): Promise<Result<{ id: string; title: string; headline: string; variations: { index: number; versionId?: string; error?: string }[] }>> {
  const made = await createDesign(db, input);
  if (!made.ok) return made;
  // Only as many pictures as they have left (the rest can be painted later).
  const left = count > 0 ? (await designAccess(db)).picturesLeft : null;
  const n = Math.min(Math.max(Math.round(count), 0), made.data.brief.variations.length, 3, left ?? 3);
  const painted = await Promise.all(Array.from({ length: n }, (_, i) => paintVariation(db, made.data.id, i)));
  const variations = painted.map((r, i) => (r.ok ? { index: i + 1, versionId: r.data.versionId } : { index: i + 1, error: r.error }));
  const first = variations.find((v) => v.versionId);
  if (first?.versionId) await pickVersion(db, made.data.id, first.versionId);
  return { ok: true, data: { id: made.data.id, title: made.data.brief.title || "Untitled design", headline: made.data.brief.text.headline, variations } };
}
