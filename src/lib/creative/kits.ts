import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanWebsite } from "@/lib/lead-gen/site";
import { brandFromSite, fetchLogo, paletteFrom } from "./brand";
import { filesPrefix, inScope, scopeFor, type DesignScope } from "./scope";
import type { KitTokens } from "./tokens";
import type { KitComponents, KitCopy, KitFonts, KitImagery } from "./types";

// Brand kits: a business's logo, colors, voice and facts, reused every time
// you design for them. Made from their website the first time.

export type KitRow = {
  id: string; workspace_id?: string | null; name: string; website: string | null; contact_id: string | null; logo_path: string | null; colors: Record<string, string>; voice: string | null; notes: string | null;
  tokens?: Partial<KitTokens> | null; fonts?: KitFonts | null; components?: KitComponents | null; imagery?: KitImagery | null; copy?: KitCopy | null;
};
const COLS = "id, workspace_id, name, website, contact_id, logo_path, colors, voice, notes, tokens, fonts, components, imagery, copy";

/** The house style: the kit marked default (Redial's for staff, your own otherwise). */
export async function defaultKit(db: SupabaseClient, scope: Pick<DesignScope, "workspaceId">): Promise<KitRow | null> {
  const { data } = await inScope(db.from("creative_brand_kits").select(COLS), scope).is("archived_at", null).eq("is_default", true).limit(1).maybeSingle();
  return (data as KitRow) ?? null;
}

export async function kitById(db: SupabaseClient, id: string): Promise<KitRow | null> {
  const { data } = await db.from("creative_brand_kits").select(COLS).eq("id", id).is("archived_at", null).maybeSingle();
  return (data as KitRow) ?? null;
}


const host = (w: string | null) => { try { return w ? new URL(w).hostname.replace(/^www\./, "") : null; } catch { return null; } };

export async function findKit(db: SupabaseClient, scope: Pick<DesignScope, "workspaceId">, by: { contactId?: string | null; website?: string | null }): Promise<KitRow | null> {
  if (by.contactId) {
    const { data } = await inScope(db.from("creative_brand_kits").select(COLS), scope).is("archived_at", null).eq("contact_id", by.contactId).order("updated_at", { ascending: false }).limit(1).maybeSingle();
    if (data) return data as KitRow;
  }
  const h = host(cleanWebsite(by.website));
  if (h) {
    const { data } = await inScope(db.from("creative_brand_kits").select(COLS), scope).is("archived_at", null).ilike("website", `%${h}%`).order("updated_at", { ascending: false }).limit(1).maybeSingle();
    if (data) return data as KitRow;
  }
  return null;
}

/** Fills a kit from its website: logo, colors and facts. Keeps what's already set. */
export async function fillFromSite(db: SupabaseClient, kit: KitRow): Promise<{ kit: KitRow; read: boolean }> {
  const site = kit.website ? await brandFromSite(kit.website) : null;
  if (!site) return { kit, read: false };
  const patch: Partial<KitRow> = { website: site.website };
  if (!kit.colors?.accent) {
    const palette = paletteFrom(site.colors);
    if (palette) patch.colors = palette;
  }
  if (!kit.logo_path && site.logoUrl) {
    const logo = await fetchLogo(site.logoUrl);
    if (logo) {
      const path = `${filesPrefix(kit.workspace_id)}/kits/${kit.id}/logo-${Date.now()}.${logo.ext}`;
      const up = await db.storage.from("creatives").upload(path, logo.bytes, { contentType: logo.mime });
      if (!up.error) patch.logo_path = path;
    }
  }
  if (!kit.notes) {
    const facts = [site.phone && `Phone: ${site.phone}`, site.address && `Address: ${site.address}`, site.description && `About: ${site.description}`].filter(Boolean).join("\n");
    if (facts) patch.notes = facts.slice(0, 4000);
  }
  const { data, error } = await db.from("creative_brand_kits").update(patch).eq("id", kit.id).select(COLS).single();
  if (error) throw new Error(error.message);
  return { kit: data as KitRow, read: true };
}

/** The business's kit, made from its website if there isn't one yet. */
export async function kitFor(db: SupabaseClient, b: { name: string; website: string | null; contactId: string | null }): Promise<KitRow> {
  const scope = await scopeFor(db);
  const found = await findKit(db, scope, { contactId: b.contactId, website: b.website });
  if (found) return found;
  const { data, error } = await db.from("creative_brand_kits")
    .insert({ workspace_id: scope.workspaceId, name: b.name.slice(0, 120), website: cleanWebsite(b.website), contact_id: b.contactId })
    .select(COLS).single();
  if (error) throw new Error(error.message);
  return (await fillFromSite(db, data as KitRow)).kit;
}
