"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminAudit } from "@/lib/admin/audit";
import { requireStaff } from "@/lib/admin/guard";
import { queueAutomations } from "@/lib/comms/automations";
import { geocode } from "@/lib/crm/geocode";
import { contactsToDeals } from "@/lib/crm/ops";
import { email as cleanEmail, list, refresh as refreshCrm, text, uuids, type Result } from "@/lib/crm/validate";
import { isUuid } from "@/lib/data";
import { prospectE164 } from "@/lib/prospects/phone";
import { searchPlacesText, type PlaceResult } from "@/lib/prospects/places";
import { monthSpent } from "@/lib/prospects/runner";
import { loadProspecting } from "@/lib/prospects/settings";
import { insertPlaces } from "@/lib/prospects/ops";
import { createClient } from "@/lib/supabase/server";
import { checkSite, cleanWebsite } from "./site";
import { FINGERPRINT_CATEGORIES, RESULT_STATUSES, type Fingerprint, type LeadGenSearch, type ResultPatch, type ResultStatus, type SearchInput } from "./types";

// Lead Gen (Leads -> Lead Gen): saved searches, running them on Google Maps,
// reading each business's website for the software it uses, and turning the
// finds into leads. Staff only for now (crm.manage; searching Google spends
// money, so it needs prospects.run and counts against the prospecting cap).
// RLS checks every row again. Changes are audited.

const PATH = "/leads/lead-gen";
const refresh = () => revalidatePath(PATH, "layout");
const words = (v: unknown, max = 15, len = 80) => list(v, max, len);

function cleanSearch(i: Partial<SearchInput>): Record<string, unknown> | string {
  const name = text(i.name, 120);
  if (!name) return "Give the search a name.";
  const urls = words(i.urls, 50, 500).map(cleanWebsite).filter((u): u is string => Boolean(u));
  const row = {
    name, terms: words(i.terms), categories: words(i.categories), business_names: words(i.business_names, 30, 120), urls,
    city: text(i.city, 80), state: text(i.state, 40), zip: text(i.zip, 10),
    radius_miles: i.radius_miles ? Math.min(100, Math.max(1, Math.round(Number(i.radius_miles)) || 0)) || null : null,
    software: words(i.software, 40, 40), pages: Math.min(3, Math.max(1, Math.round(Number(i.pages) || 1))),
    min_rating: i.min_rating != null && String(i.min_rating) !== "" ? Math.min(5, Math.max(0, Number(i.min_rating) || 0)) : null,
    min_reviews: i.min_reviews != null && String(i.min_reviews) !== "" ? Math.max(0, Math.round(Number(i.min_reviews) || 0)) : null,
    require_website: i.require_website !== false, notes: text(i.notes, 2000),
  };
  if (!row.terms.length && !row.categories.length && !row.business_names.length && !row.urls.length)
    return "Add at least one search term, category, business name or website.";
  if ((row.terms.length || row.categories.length) && !row.city && !row.state && !row.zip) return "Add a city, state or ZIP code to search in.";
  return row;
}

export async function saveSearch(input: Partial<SearchInput>, id?: string): Promise<Result> {
  await requireStaff("crm.manage");
  const row = cleanSearch(input);
  if (typeof row === "string") return { error: row };
  const db = await createClient();
  if (id) {
    if (!isUuid(id)) return { error: "Not found." };
    const { error } = await db.from("lead_gen_searches").update({ ...row, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) return { error: error.message };
    await adminAudit(db, "lead_gen.search.update", { type: "lead_gen_search", id }, { name: row.name });
    refresh();
    return { ok: "Search saved.", id };
  }
  const { data, error } = await db.from("lead_gen_searches").insert(row).select("id").single();
  if (error || !data) return { error: error?.message ?? "Couldn't save the search." };
  await adminAudit(db, "lead_gen.search.create", { type: "lead_gen_search", id: data.id }, { name: row.name });
  refresh();
  return { ok: "Search saved.", id: data.id };
}

export async function deleteSearch(id: string): Promise<Result> {
  await requireStaff("crm.manage");
  if (!isUuid(id)) return { error: "Not found." };
  const db = await createClient();
  const { error } = await db.from("lead_gen_searches").delete().eq("id", id);
  if (error) return { error: error.message };
  await adminAudit(db, "lead_gen.search.delete", { type: "lead_gen_search", id });
  refresh();
  return { ok: "Search deleted. Businesses it found stay in New Leads." };
}

// ── Running a search ────────────────────────────────────────────────────

const miles = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
};

function queriesFor(s: LeadGenSearch): string[] {
  const where = [s.city, s.state, s.zip].filter(Boolean).join(" ");
  const inWhere = (q: string) => (where ? `${q} in ${where}` : q);
  return [...new Set([...s.terms, ...s.categories].map(inWhere).concat(s.business_names.map((n) => (where ? `${n} ${where}` : n))))].slice(0, 20);
}

export type RunResult = Result & { added?: number; skipped?: number; searches?: number; spentCents?: number; capCents?: number; pending?: number };

export async function runSearch(id: string): Promise<RunResult> {
  await requireStaff("crm.manage");
  if (!isUuid(id)) return { error: "Not found." };
  const db = await createClient();
  const { data: s } = await db.from("lead_gen_searches").select("*").eq("id", id).maybeSingle<LeadGenSearch>();
  if (!s) return { error: "Not found." };
  const queries = queriesFor(s);
  if (queries.length) await requireStaff("prospects.run"); // Google searches cost money

  await db.from("lead_gen_searches").update({ status: "searching", last_error: null, last_run_at: new Date().toISOString() }).eq("id", id);
  const settings = await loadProspecting(db);
  const cost = settings.placesPageCents;
  let spent = await monthSpent(db);
  const center = s.radius_miles && (s.zip || s.city) ? await geocode([s.city, s.state, s.zip].filter(Boolean).join(", ")) : null;
  const near = center && s.radius_miles ? { ...center, meters: s.radius_miles * 1609 } : undefined;

  const found = new Map<string, PlaceResult>();
  let searches = 0;
  let stop: string | null = null;
  outer: for (const q of queries) {
    let token: string | undefined;
    for (let page = 1; page <= s.pages; page++) {
      if (spent + cost > settings.monthlyCapCents) { stop = `Stopped at this month's prospecting cap ($${(settings.monthlyCapCents / 100).toFixed(2)}). Raise it in Prospects → Settings.`; break outer; }
      const r = await searchPlacesText(q, token, near);
      if (r.error) { stop = r.error; break outer; }
      searches++;
      spent += cost;
      await db.from("places_searches").insert({ query: q.slice(0, 200), page, results: r.results?.length ?? 0, cost_cents: cost });
      for (const p of r.results ?? []) if (!found.has(p.placeId)) found.set(p.placeId, p);
      if (!r.next) break;
      token = r.next;
    }
  }

  // Keep what fits the search.
  const keep = [...found.values()].filter((p) => p.open
    && (!s.require_website || p.website)
    && (s.min_rating == null || (p.rating ?? 0) >= s.min_rating)
    && (s.min_reviews == null || (p.reviews ?? 0) >= s.min_reviews)
    && (!center || !s.radius_miles || p.lat == null || p.lng == null || miles(center, { lat: p.lat, lng: p.lng }) <= s.radius_miles));

  const added = await addPlaces(db, id, keep) + await addUrls(db, id, s.urls);
  const skipped = found.size - keep.length;
  const { count: pending } = await db.from("lead_gen_results").select("id", { count: "exact", head: true }).eq("search_id", id).eq("site_status", "pending");
  const { count: total } = await db.from("lead_gen_results").select("id", { count: "exact", head: true }).eq("search_id", id);
  await db.from("lead_gen_searches").update({
    status: stop && !added ? "error" : pending ? "checking" : "done", last_error: stop, found: total ?? 0, updated_at: new Date().toISOString(),
  }).eq("id", id);
  await adminAudit(db, "lead_gen.search.run", { type: "lead_gen_search", id }, { searches, cost_cents: searches * cost, found: found.size, added, skipped });
  refresh();
  if (stop && !added) return { error: stop, searches, spentCents: spent, capCents: settings.monthlyCapCents };
  return {
    ok: `${added} new ${added === 1 ? "business" : "businesses"} found${skipped ? `, ${skipped} left out by your filters` : ""}.${stop ? ` ${stop}` : ""}`,
    added, skipped, searches, spentCents: spent, capCents: settings.monthlyCapCents, pending: pending ?? 0,
  };
}

async function addPlaces(db: SupabaseClient, searchId: string, places: PlaceResult[]): Promise<number> {
  if (!places.length) return 0;
  const { data: have } = await db.from("lead_gen_results").select("place_id").is("workspace_id", null).in("place_id", places.map((p) => p.placeId));
  const known = new Set((have ?? []).map((h) => h.place_id as string));
  const rows = places.filter((p) => !known.has(p.placeId)).map((p) => {
    const website = cleanWebsite(p.website);
    return {
      search_id: searchId, place_id: p.placeId, name: p.name.slice(0, 200), website, phone: p.phone, phone_e164: p.phoneE164,
      address: p.address, city: p.city, state: p.state, zip: p.zip, category: p.category,
      rating: p.rating != null ? Math.round(p.rating * 10) / 10 : null, reviews: p.reviews, latitude: p.lat, longitude: p.lng,
      site_status: website ? "pending" : "no_site",
    };
  });
  if (!rows.length) return 0;
  const { error } = await db.from("lead_gen_results").insert(rows);
  return error ? 0 : rows.length;
}

async function addUrls(db: SupabaseClient, searchId: string, urls: string[]): Promise<number> {
  if (!urls.length) return 0;
  const { data: have } = await db.from("lead_gen_results").select("website").is("workspace_id", null).in("website", urls);
  const known = new Set((have ?? []).map((h) => h.website as string));
  const rows = urls.filter((u) => !known.has(u)).map((u) => ({
    search_id: searchId, website: u, name: new URL(u).hostname.replace(/^www\./, "").slice(0, 200), site_status: "pending",
  }));
  if (!rows.length) return 0;
  const { error } = await db.from("lead_gen_results").insert(rows);
  return error ? 0 : rows.length;
}

// ── Reading websites ────────────────────────────────────────────────────
// A few sites at a time; the page keeps calling until none are left, so a
// long list never runs into a request time limit.

export async function checkSites(searchId?: string | null, ids?: string[]): Promise<Result & { checked?: number; matched?: number; remaining?: number }> {
  await requireStaff("crm.manage");
  const db = await createClient();
  let q = db.from("lead_gen_results").select("id, website, email").is("workspace_id", null);
  if (ids?.length) q = q.in("id", uuids(ids).slice(0, 8));
  else {
    q = q.eq("site_status", "pending");
    if (searchId && isUuid(searchId)) q = q.eq("search_id", searchId);
  }
  const { data: rows, error } = await q.order("created_at").limit(8);
  if (error) return { error: error.message };
  const { data: prints } = await db.from("lead_gen_fingerprints").select("*").eq("active", true);
  const fps = (prints ?? []) as Fingerprint[];
  // Website platforms are kept apart: nearly every site runs on one, so they
  // don't make a business a match.
  const platform = new Set(fps.filter((f) => f.category === "website").map((f) => f.slug));
  const now = new Date().toISOString();
  let matched = 0;
  await Promise.all((rows ?? []).map(async (r) => {
    const c = await checkSite(r.website as string | null, fps);
    const software = c.software.filter((s) => !platform.has(s));
    if (software.length) matched++;
    await db.from("lead_gen_results").update({
      software, platforms: c.software.filter((s) => platform.has(s)), evidence: c.evidence, site_status: c.status, checked_at: now, updated_at: now,
      ...(r.email ? {} : c.email ? { email: c.email } : {}),
    }).eq("id", r.id);
  }));

  let remaining = 0;
  if (!ids?.length) {
    let rest = db.from("lead_gen_results").select("id", { count: "exact", head: true }).is("workspace_id", null).eq("site_status", "pending");
    if (searchId && isUuid(searchId)) rest = rest.eq("search_id", searchId);
    remaining = (await rest).count ?? 0;
  }
  if (searchId && isUuid(searchId) && !remaining) await finishSearch(db, searchId);
  refresh();
  return { ok: `${rows?.length ?? 0} websites read.`, checked: rows?.length ?? 0, matched, remaining };
}

async function finishSearch(db: SupabaseClient, id: string) {
  const { data: s } = await db.from("lead_gen_searches").select("software, status").eq("id", id).maybeSingle<{ software: string[]; status: string }>();
  if (!s) return;
  const { data: rows } = await db.from("lead_gen_results").select("software").eq("search_id", id);
  const want = new Set(s.software);
  const matched = (rows ?? []).filter((r) => (r.software as string[]).some((x) => !want.size || want.has(x))).length;
  await db.from("lead_gen_searches").update({ matched, found: rows?.length ?? 0, status: s.status === "error" ? "error" : "done", updated_at: new Date().toISOString() }).eq("id", id);
}

// ── New Leads: quick actions ────────────────────────────────────────────

export async function setResultStatus(ids: string[], status: ResultStatus): Promise<Result> {
  await requireStaff("crm.manage");
  if (!RESULT_STATUSES.some((s) => s.id === status)) return { error: "Pick a status." };
  const db = await createClient();
  const list = uuids(ids);
  const { error } = await db.from("lead_gen_results").update({ status, updated_at: new Date().toISOString() }).in("id", list);
  if (error) return { error: error.message };
  await adminAudit(db, "lead_gen.results.status", undefined, { count: list.length, status });
  refresh();
  const label = RESULT_STATUSES.find((s) => s.id === status)!.label;
  return { ok: `${list.length} marked ${label}.` };
}

export async function updateResult(id: string, patch: ResultPatch): Promise<Result> {
  await requireStaff("crm.manage");
  if (!isUuid(id)) return { error: "Not found." };
  const row: Record<string, unknown> = {};
  if ("name" in patch) { const n = text(patch.name, 200); if (!n) return { error: "Give the business a name." }; row.name = n; }
  if ("website" in patch) row.website = cleanWebsite(patch.website);
  if ("phone" in patch) { row.phone = text(patch.phone, 40); row.phone_e164 = row.phone ? prospectE164(String(row.phone)) : null; }
  if ("email" in patch) { const e = cleanEmail(patch.email); if (e === false) return { error: "That email doesn't look right." }; row.email = e; }
  for (const k of ["address", "city", "state", "zip", "category"] as const) if (k in patch) row[k] = text(patch[k], 200);
  if ("notes" in patch) row.notes = text(patch.notes, 5000);
  const db = await createClient();
  const { error } = await db.from("lead_gen_results").update({ ...row, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return { error: error.message };
  await adminAudit(db, "lead_gen.result.update", { type: "lead_gen_result", id }, { fields: Object.keys(row) });
  refresh();
  return { ok: "Saved." };
}

export async function scheduleFollowUp(ids: string[], at: string | null): Promise<Result> {
  await requireStaff("crm.manage");
  const when = at ? new Date(at) : null;
  if (at && (!when || Number.isNaN(when.getTime()))) return { error: "Pick a date and time." };
  const db = await createClient();
  const list = uuids(ids);
  const { data: rows, error } = await db.from("lead_gen_results").update({ follow_up_at: when?.toISOString() ?? null, updated_at: new Date().toISOString() })
    .in("id", list).select("contact_id, name");
  if (error) return { error: error.message };
  // Leads already in the CRM get a follow-up task there too.
  const tasks = (rows ?? []).filter((r) => r.contact_id && when).map((r) => ({ kind: "task", contact_id: r.contact_id, body: `Follow up with ${r.name} (Lead Gen)`, due_at: when!.toISOString() }));
  if (tasks.length) await db.from("crm_activities").insert(tasks);
  await adminAudit(db, "lead_gen.results.follow_up", undefined, { count: list.length, at: when?.toISOString() ?? null });
  refresh();
  return { ok: when ? `Follow-up set for ${list.length === 1 ? "this business" : `${list.length} businesses`}.` : "Follow-up cleared." };
}

export async function deleteResults(ids: string[]): Promise<Result> {
  await requireStaff("crm.manage");
  const db = await createClient();
  const list = uuids(ids);
  const { error } = await db.from("lead_gen_results").delete().in("id", list);
  if (error) return { error: error.message };
  await adminAudit(db, "lead_gen.results.delete", undefined, { count: list.length });
  refresh();
  return { ok: `${list.length} deleted. A new search can find them again.` };
}

// Found businesses -> CRM leads (Admin -> Leads), optionally straight into
// the pipeline. A business already in the CRM (same phone or email) is
// linked, not duplicated. Returns the contact ids, for Email next.
export async function resultsToLeads(ids: string[], pipeline = false): Promise<Result & { contactIds?: string[] }> {
  await requireStaff("crm.manage");
  const db = await createClient();
  const list = uuids(ids);
  if (!list.length) return { error: "Pick at least one business." };
  const [{ data: rows, error }, { data: prints }] = await Promise.all([
    db.from("lead_gen_results").select("*").is("workspace_id", null).in("id", list),
    db.from("lead_gen_fingerprints").select("slug, name"),
  ]);
  if (error) return { error: error.message };
  const nameOf = new Map((prints ?? []).map((p) => [p.slug as string, p.name as string]));
  const contactIds: string[] = [];
  const fresh: string[] = [];
  let linked = 0;

  for (const r of rows ?? []) {
    let contactId = r.contact_id as string | null;
    if (!contactId && (r.phone_e164 || r.email)) {
      let q = db.from("crm_contacts").select("id").is("workspace_id", null);
      q = r.phone_e164 ? q.eq("phone", r.phone_e164) : q.eq("email", r.email);
      contactId = (await q.limit(1).maybeSingle()).data?.id ?? null;
      if (contactId) linked++;
    }
    if (!contactId) {
      const software = (r.software as string[]).map((s) => nameOf.get(s) ?? s);
      const notes = [
        software.length ? `Found by Lead Gen: their website uses ${software.join(", ")}.` : "Found by Lead Gen.",
        ...(r.evidence as { slug: string; page: string }[]).map((e) => `${nameOf.get(e.slug) ?? e.slug}: seen on ${e.page}`),
        r.notes,
      ].filter(Boolean).join("\n").slice(0, 10000);
      const { data: made, error: e } = await db.from("crm_contacts").insert({
        kind: "business", first_name: String(r.name).slice(0, 100), company_name: r.name, phone: r.phone_e164 ?? r.phone, email: r.email,
        website: r.website, address: r.address, city: r.city, state: r.state, zip: r.zip,
        source: "Lead Gen", interest: software.length ? `Uses ${software.slice(0, 3).join(", ")}` : null,
        role: "lead", lead_status: "new", notes,
        tags: [...new Set(["source:lead-gen", ...(r.software as string[]).map((s) => `software:${s}`), ...((r.platforms as string[] | null) ?? []).map((s) => `platform:${s}`), r.category && String(r.category).toLowerCase().replace(/[^a-z0-9]+/g, "-")].filter(Boolean) as string[])].slice(0, 20),
        details: Object.fromEntries(Object.entries({ "Google rating": r.rating != null ? `${r.rating} (${r.reviews ?? 0} reviews)` : null, Category: r.category }).filter(([, v]) => v)),
      }).select("id").single();
      if (e || !made) return { error: e?.message ?? "Couldn't create the lead." };
      contactId = made.id as string;
      fresh.push(contactId);
      // The map position is set after (an insert can't write it).
      if (r.latitude != null && r.longitude != null) {
        await db.from("crm_contacts").update({ latitude: r.latitude, longitude: r.longitude, geocoded_address: [r.address, r.city, r.state, r.zip].filter(Boolean).join(", ") || null }).eq("id", contactId);
      }
    }
    contactIds.push(contactId);
    await db.from("lead_gen_results").update({ contact_id: contactId, status: pipeline ? "in_pipeline" : "lead", updated_at: new Date().toISOString() }).eq("id", r.id);
  }
  if (fresh.length) await queueAutomations(db, "lead_created", fresh.map((contactId) => ({ contactId })));
  let deals = "";
  if (pipeline && contactIds.length) {
    const d = await contactsToDeals(db, contactIds);
    if (d.error) return { error: d.error, contactIds };
    deals = ` ${d.created ?? 0} added to the pipeline${d.skipped ? ` (${d.skipped} already there)` : ""}.`;
  }
  await adminAudit(db, "lead_gen.results.to_leads", undefined, { count: contactIds.length, created: fresh.length, linked, pipeline });
  refresh();
  refreshCrm();
  return { ok: `${fresh.length} new ${fresh.length === 1 ? "lead" : "leads"}${linked ? `, ${linked} already in your contacts` : ""}.${deals}`, contactIds };
}

// ── Software library ────────────────────────────────────────────────────

export async function saveFingerprint(input: { id?: string; name: string; category: string; patterns: string }): Promise<Result> {
  await requireStaff("crm.manage");
  const name = text(input.name, 80);
  if (!name) return { error: "Name the software." };
  const patterns = list(input.patterns, 30, 120).map((p) => p.toLowerCase());
  if (!patterns.length) return { error: "Add at least one trace to look for, like its domain (calendly.com)." };
  const category = FINGERPRINT_CATEGORIES.some((c) => c.id === input.category) ? input.category : "other";
  const db = await createClient();
  if (input.id) {
    if (!isUuid(input.id)) return { error: "Not found." };
    const { error } = await db.from("lead_gen_fingerprints").update({ name, category, patterns, updated_at: new Date().toISOString() }).eq("id", input.id);
    if (error) return { error: error.message };
  } else {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "software";
    const { error } = await db.from("lead_gen_fingerprints").insert({ slug: slug.length < 2 ? `${slug}-x` : slug, name, category, patterns });
    if (error) return { error: /duplicate/i.test(error.message) ? "That software is already in the list." : error.message };
  }
  await adminAudit(db, "lead_gen.fingerprint.save", undefined, { name, patterns });
  refresh();
  return { ok: `${name} saved.` };
}

export async function setFingerprintActive(id: string, active: boolean): Promise<Result> {
  await requireStaff("crm.manage");
  if (!isUuid(id)) return { error: "Not found." };
  const db = await createClient();
  const { error } = await db.from("lead_gen_fingerprints").update({ active, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return { error: error.message };
  await adminAudit(db, "lead_gen.fingerprint.active", { type: "lead_gen_fingerprint", id }, { active });
  refresh();
  return { ok: active ? "Turned on." : "Turned off." };
}

export async function deleteFingerprint(id: string): Promise<Result> {
  await requireStaff("crm.manage");
  if (!isUuid(id)) return { error: "Not found." };
  const db = await createClient();
  const { error, count } = await db.from("lead_gen_fingerprints").delete({ count: "exact" }).eq("id", id);
  if (error) return { error: error.message };
  if (!count) return { error: "Built-in software can be turned off, not deleted." };
  await adminAudit(db, "lead_gen.fingerprint.delete", { type: "lead_gen_fingerprint", id });
  refresh();
  return { ok: "Deleted." };
}

// Look up carriers: Lookup runs on the Prospects list, so the picked
// businesses join it first (by phone; ones already there are reused).
// Returns their prospect ids for the Lookup panel.
export async function resultsToProspects(ids: string[]): Promise<Result & { prospectIds?: string[]; noPhone?: number }> {
  await requireStaff("crm.manage");
  const list = uuids(ids).slice(0, 200);
  if (!list.length) return { error: "Nothing selected." };
  const db = await createClient();
  const { data, error } = await db.from("lead_gen_results")
    .select("place_id, name, phone, phone_e164, website, address, city, state, zip, category, rating, reviews, latitude, longitude")
    .is("workspace_id", null).in("id", list);
  if (error) return { error: error.message };
  const rows = (data ?? []).filter((r) => r.phone_e164 || r.phone);
  const noPhone = (data ?? []).length - rows.length;
  if (!rows.length) return { error: "None of these have a phone number." };
  const places: PlaceResult[] = rows.map((r) => ({
    placeId: r.place_id ?? "", name: r.name, phone: r.phone, phoneE164: r.phone_e164, website: r.website,
    address: r.address, address2: null, city: r.city, state: r.state, zip: r.zip, country: "US", category: r.category,
    rating: r.rating == null ? null : Number(r.rating), reviews: r.reviews, lat: r.latitude, lng: r.longitude, open: true,
  }));
  const added = await insertPlaces(db, places, "lead-gen");
  if (added.error) return { error: added.error };
  const phones = [...new Set(rows.map((r) => prospectE164(String(r.phone_e164 ?? r.phone ?? ""))).filter((p): p is string => Boolean(p)))];
  const { data: found, error: e2 } = await db.from("prospects").select("id").is("workspace_id", null).in("phone_e164", phones);
  if (e2) return { error: e2.message };
  revalidatePath("/admin/prospects");
  return { prospectIds: (found ?? []).map((p) => p.id as string), noPhone };
}
