import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Layout } from "./layout";
import { designScope, inScope } from "./scope";
import type { BrandKit, Business, Creative } from "./types";

// Staff see Redial's own designs (workspace_id null); everyone else sees their
// own (scope.ts). RLS is the real check.
export async function listCreatives(): Promise<Creative[]> {
  const db = await createClient();
  const { data, error } = await inScope(db
    .from("creatives")
    .select("id, title, type, status, goal, source, prompt, sizes, tags, brand_kit_id, contact_id, recording_id, current_version_id, scheduled_at, cover_path, created_at, updated_at, biz:brief->business, contact:crm_contacts(first_name, last_name, company_name), kit:creative_brand_kits(name)"), await designScope())
    .order("updated_at", { ascending: false })
    .limit(500);
  if (error) {
    console.error("[creatives]", error.message);
    return [];
  }
  const rows = data ?? [];
  const paths = rows.map((r) => r.cover_path).filter((p): p is string => Boolean(p));
  const urls = new Map<string, string>();
  if (paths.length) {
    const { data: signed } = await db.storage.from("creatives").createSignedUrls(paths, 60 * 60);
    for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
  }
  return rows.map(({ cover_path, contact, kit, biz, ...r }) => {
    const c = (Array.isArray(contact) ? contact[0] : contact) as { first_name: string | null; last_name: string | null; company_name: string | null } | null;
    const person = [c?.first_name, c?.last_name].filter(Boolean).join(" ");
    const k = (Array.isArray(kit) ? kit[0] : kit) as { name: string } | null;
    return {
      ...r,
      cover: cover_path ? urls.get(cover_path) ?? null : null,
      business: c?.company_name || person || (biz as { name?: string } | null)?.name || null,
      brandKit: k?.name ?? null,
    } as Creative;
  });
}

const KIT_COLS = "id, name, website, contact_id, logo_path, colors, voice, notes, is_default, updated_at, version, tokens, fonts, components, imagery, copy";

export async function listBrandKits(): Promise<BrandKit[]> {
  const db = await createClient();
  const { data, error } = await inScope(db.from("creative_brand_kits").select(KIT_COLS), await designScope()).is("archived_at", null).order("updated_at", { ascending: false }).limit(1000);
  if (error) { console.error("[brand kits]", error.message); return []; }
  const paths = (data ?? []).map((k) => k.logo_path).filter((p): p is string => Boolean(p));
  const urls = new Map<string, string>();
  if (paths.length) {
    const { data: signed } = await db.storage.from("creatives").createSignedUrls(paths, 60 * 60);
    for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
  }
  return (data ?? []).map((k) => ({ ...k, logo: k.logo_path ? urls.get(k.logo_path) ?? null : null })) as BrandKit[];
}

const ROLE_GROUP: Record<string, Business["group"]> = { lead: "Leads", prospect: "Prospects", client: "Clients" };
const place = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(", ") || null;

/** Every business Redial's staff can design for, for the picker (none for
 *  everyone else: they design for their own business). */
export async function listBusinesses(): Promise<Business[]> {
  if (!(await designScope()).staff) return [];
  const db = await createClient();
  const [contacts, prospects, found] = await Promise.all([
    db.from("crm_contacts").select("id, first_name, last_name, company_name, role, website").is("workspace_id", null).neq("status", "archived").order("updated_at", { ascending: false }).limit(3000),
    db.from("prospects").select("id, business_name, website, phone_e164, address, city, state, category, crm_contact_id").is("workspace_id", null).is("crm_contact_id", null).order("created_at", { ascending: false }).limit(2000),
    db.from("lead_gen_results").select("id, name, website, phone, address, city, state, category, contact_id").is("workspace_id", null).is("contact_id", null).neq("status", "archived").order("created_at", { ascending: false }).limit(2000),
  ]);
  for (const r of [contacts, prospects, found]) if (r.error) console.error("[businesses]", r.error.message);
  const out: Business[] = [];
  for (const c of contacts.data ?? []) {
    const name = c.company_name || [c.first_name, c.last_name].filter(Boolean).join(" ");
    if (name) out.push({ key: `c:${c.id}`, name, group: ROLE_GROUP[c.role] ?? "Contacts", website: c.website, phone: null, address: null, category: null, contactId: c.id });
  }
  for (const p of prospects.data ?? []) {
    if (p.business_name) out.push({ key: `p:${p.id}`, name: p.business_name, group: "Prospects", website: p.website, phone: p.phone_e164, address: place(p.address, p.city, p.state), category: p.category, contactId: null });
  }
  for (const g of found.data ?? []) {
    out.push({ key: `g:${g.id}`, name: g.name, group: "Lead Gen", website: g.website, phone: g.phone, address: place(g.address, g.city, g.state), category: g.category, contactId: null });
  }
  return out;
}

export type IdeaRecording = { id: string; title: string; createdAt: string };

/** Recordings with a finished summary, newest first, for "Use an Echo recording". */
export async function listIdeaRecordings(): Promise<IdeaRecording[]> {
  const db = await createClient();
  const { data, error } = await db.from("recordings").select("id, title, created_at")
    .eq("status", "generated").is("deleted_at", null)
    .order("created_at", { ascending: false }).limit(300);
  if (error) {
    console.error("[design recordings]", error.message);
    return [];
  }
  return (data ?? []).map((r) => ({ id: r.id, title: r.title || "Untitled recording", createdAt: r.created_at }));
}

export type CreativeVersion = { id: string; label: string | null; created_at: string; layout: Layout; art: { path: string | null; prompt: string; provider?: string; model?: string } };
export type CreativeDetail = {
  id: string; title: string; type: string; status: string; sizes: string[]; prompt: string | null;
  current_version_id: string | null; logo: string | null; versions: CreativeVersion[];
  brand_kit_id: string | null; contact_id: string | null; goal: string;
};

/** One design with every saved version, newest first (for the editor). */
export async function getCreative(id: string): Promise<CreativeDetail | null> {
  const db = await createClient();
  const [{ data: c }, { data: versions }] = await Promise.all([
    db.from("creatives").select("id, title, type, status, sizes, prompt, goal, current_version_id, brand_kit_id, contact_id, brief").eq("id", id).maybeSingle(),
    db.from("creative_versions").select("id, label, created_at, layout, art").eq("creative_id", id).order("created_at", { ascending: false }).limit(200),
  ]);
  if (!c) return null;
  const { brief, ...rest } = c;
  return { ...rest, logo: (brief as { logo?: string | null } | null)?.logo ?? null, versions: (versions ?? []) as CreativeVersion[] };
}

export type MockupDesign = { id: string; title: string; currentVersionId: string | null; firstSize: string | null };
export type MockupAsset = { id: string; creativeId: string; path: string; url: string | null; role: "mockup" | "scene"; meta: Record<string, unknown>; createdAt: string };

/** What the Mockups tab needs: designs with a picture, saved mockups and painted scenes. */
export async function listMockupData(): Promise<{ designs: MockupDesign[]; assets: MockupAsset[] }> {
  const db = await createClient();
  const [{ data: designs }, { data: assets }] = await Promise.all([
    inScope(db.from("creatives").select("id, title, current_version_id, sizes, status"), await designScope()).neq("status", "archived")
      .not("current_version_id", "is", null).order("updated_at", { ascending: false }).limit(300),
    db.from("creative_assets").select("id, creative_id, path, meta, created_at").eq("kind", "mockup").order("created_at", { ascending: false }).limit(200),
  ]);
  const rows = assets ?? [];
  const urls = new Map<string, string>();
  if (rows.length) {
    const { data: signed } = await db.storage.from("creatives").createSignedUrls(rows.map((r) => r.path), 60 * 60);
    for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
  }
  return {
    designs: (designs ?? []).map((d) => ({ id: d.id, title: d.title, currentVersionId: d.current_version_id, firstSize: d.sizes?.[0] ?? null })),
    assets: rows.map((r) => {
      const meta = (r.meta ?? {}) as Record<string, unknown>;
      return { id: r.id, creativeId: r.creative_id, path: r.path, url: urls.get(r.path) ?? null, role: meta.role === "scene" ? "scene" : "mockup", meta, createdAt: r.created_at };
    }),
  };
}

export type KitVersion = { id: string; version: number; note: string | null; created_at: string };

/** A kit's saved versions, newest first. */
export async function listKitVersions(kitId: string): Promise<KitVersion[]> {
  const db = await createClient();
  const { data } = await db.from("creative_brand_kit_versions").select("id, version, note, created_at").eq("kit_id", kitId).order("version", { ascending: false }).limit(50);
  return (data ?? []) as KitVersion[];
}

export type SendContact = { id: string; name: string; company: string | null; email: string | null; phone: string | null; role: string };
export type SendPage = {
  slug: string; headline: string; body: string | null; cta: string; published: boolean; views: number; leads: number;
  /** A/B test (null when none is running): views and leads per side since it started. */
  ab: { versionB: string | null; headlineB: string | null; startedAt: string; a: { views: number; leads: number }; b: { views: number; leads: number } } | null;
};
export type SendData = { staff: boolean; contacts: SendContact[]; page: SendPage | null };

/** What the editor's Send sheet needs: Redial's contacts and the design's
 *  landing page. Only staff send from Design for now; others copy a link. */
export async function getSendData(creativeId: string): Promise<SendData> {
  if (!(await designScope()).staff) return { staff: false, contacts: [], page: null };
  const db = await createClient();
  const [{ data: contacts, error }, { data: page }] = await Promise.all([
    db.from("crm_contacts").select("id, first_name, last_name, company_name, email, phone, role").is("workspace_id", null).neq("status", "archived")
      .order("updated_at", { ascending: false }).limit(3000),
    db.from("creative_pages").select("id, slug, headline, body, cta, published, views, version_b_id, image_url_b, headline_b, views_a, views_b, ab_started_at").eq("creative_id", creativeId).maybeSingle(),
  ]);
  if (error) console.error("[design send contacts]", error.message);
  let leads = 0;
  let ab: SendPage["ab"] = null;
  if (page) {
    const { count } = await db.from("creative_page_leads").select("id", { count: "exact", head: true }).eq("page_id", page.id);
    leads = count ?? 0;
    if (page.image_url_b && page.ab_started_at) {
      const { data: rows } = await db.from("creative_page_leads").select("variant").eq("page_id", page.id).gte("created_at", page.ab_started_at).limit(10000);
      const n = (v: string) => (rows ?? []).filter((r) => r.variant === v).length;
      ab = { versionB: page.version_b_id, headlineB: page.headline_b, startedAt: page.ab_started_at, a: { views: page.views_a, leads: n("a") }, b: { views: page.views_b, leads: n("b") } };
    }
  }
  return {
    staff: true,
    contacts: (contacts ?? []).map((c) => ({
      id: c.id, name: [c.first_name, c.last_name].filter(Boolean).join(" ") || c.company_name || c.email || "Unnamed",
      company: c.company_name, email: c.email, phone: c.phone, role: c.role,
    })),
    page: page ? { slug: page.slug, headline: page.headline, body: page.body, cta: page.cta, published: page.published, views: page.views, leads, ab } : null,
  };
}
