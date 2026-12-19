"use server";

import { after } from "next/server";
import { adminAudit } from "@/lib/admin/audit";
import { queueAutomations } from "@/lib/comms/automations";
import { removeCardImages, saveCardImage } from "@/lib/crm/card-image";
import { geocode } from "@/lib/crm/geocode";
import { moveDealStage } from "@/lib/crm/ops";
import { crmGuard as requireStaff, crmScope } from "@/lib/crm/scope";
import { STAGES } from "@/lib/crm/deals";
import { contactPlace, isActivityKind, isCompanyStatus, isContactKind, isContactRole, isLeadStatus, isStage, type ActivityKind, type CompanyStatus, type ContactRole, type DealStage, type LeadStatus } from "@/lib/crm/types";
import { cents, date, email, list, ref, refresh, text, type Result } from "@/lib/crm/validate";
import { isUuid } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { scopeStamp } from "@/lib/crm/scope";

// CRM writes (crm.manage). RLS checks the permission again; every change is
// written to the admin audit log (names and fields, never note text).

// ---------------------------------------------------------------------------
// Clients
// ---------------------------------------------------------------------------
export type CompanyInput = {
  name: string; status: CompanyStatus; website?: string; industry?: string; phone?: string; email?: string;
  address?: string; notes?: string; tags?: string; owner_id?: string; logo?: string;
};

export async function saveCompany(id: string | null, input: CompanyInput): Promise<Result> {
  await requireStaff("crm.manage");
  const name = text(input.name, 200);
  if (!name) return { error: "Give the client a name." };
  const mail = email(input.email);
  if (mail === false) return { error: "That email address doesn't look right." };
  const logo = image(input.logo);
  if (logo === false) return { error: "The logo link must start with https://, or upload an image." };
  const row = {
    ...(logo === undefined ? {} : { logo }),
    name, status: isCompanyStatus(input.status) ? input.status : "prospect",
    website: text(input.website, 300), industry: text(input.industry, 100), phone: text(input.phone, 40), email: mail,
    address: text(input.address, 400), notes: text(input.notes, 10000), tags: list(input.tags), owner_id: ref(input.owner_id),
  };
  const supabase = await createClient();
  const stamp = await scopeStamp();
  const write = (r: typeof row) => (id
    ? supabase.from("crm_companies").update(r).eq("id", id).select("id").single()
    : supabase.from("crm_companies").insert({ ...r, ...stamp }).select("id").single());
  let { data, error } = await write(row);
  // Logo column not added yet (migration 20261116180000): save everything else.
  if (error && /logo/.test(error.message) && "logo" in row) {
    const rest = { ...row } as Partial<typeof row>;
    delete rest.logo;
    ({ data, error } = await write(rest as typeof row));
  }
  if (error || !data) return { error: error?.message ?? "Couldn't save." };
  await adminAudit(supabase, id ? "crm.client.update" : "crm.client.create", { type: "crm_company", id: data.id }, { name, status: row.status });
  // Place it on the clients map when the address is new or changed.
  if (row.address) {
    const { data: geo } = await supabase.from("crm_companies").select("geocoded_address").eq("id", data.id).maybeSingle();
    if (geo?.geocoded_address !== row.address) after(() => placeOnMap(supabase, data.id, row.address!));
  }
  refresh();
  return { ok: id ? "Saved." : `${name} added.`, id: data.id };
}

export async function deleteCompany(id: string): Promise<Result> {
  await requireStaff("crm.manage");
  if (!isUuid(id)) return { error: "Not found." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("crm_companies").delete().eq("id", id).select("name").maybeSingle();
  if (error) return { error: error.message };
  if (!data) return { error: "Not found." };
  await adminAudit(supabase, "crm.client.delete", { type: "crm_company", id }, { name: data.name });
  refresh();
  return { ok: `${data.name} deleted.` };
}

// ---------------------------------------------------------------------------
// Contacts
// ---------------------------------------------------------------------------
export type ContactInput = {
  first_name: string; last_name?: string; email?: string; phone?: string; title?: string; company_id?: string;
  source?: string; notes?: string; tags?: string; owner_id?: string; role?: ContactRole; lead_status?: LeadStatus | "";
  interest?: string; website?: string; city?: string; state?: string; photo?: string;
  // Business details (migration 20261120100000).
  kind?: string; company_name?: string; logo?: string; phone_ext?: string; address?: string; address2?: string; zip?: string;
  country?: string; locations?: string; source_other?: string;
  card_photo?: string; // a scanned card's photo (JPEG data URL), kept on a new contact
  remove_card?: string; // "1": remove the contact's saved card photo
  ref_first_name?: string; ref_last_name?: string; ref_phone?: string; ref_email?: string;
  // "Both": the business's own line and inbox (kept in phones/emails, label "business"), and its industry.
  business_phone?: string; business_email?: string; industry?: string;
};

type LabeledValue = { label: string; value: string };
// Swaps the "business" entry in a phones or emails list, keeping the rest.
const withBusiness = (list: unknown, value: string | null): LabeledValue[] =>
  [...(Array.isArray(list) ? (list as LabeledValue[]).filter((x) => x?.label !== "business") : []), ...(value ? [{ label: "business", value }] : [])];

// A database that hasn't had a contact update run yet.
const MISSING_COLUMNS = "The database is missing the newest contact fields. Run supabase/migrations/20261120100000_crm_contact_business.sql in the Supabase SQL Editor, then try again.";
const missingColumn = (m: string) => /schema cache|column .* does not exist/i.test(m);

// A photo or logo from the form: a small uploaded image (data URL) or an
// https link; "" removes it; undefined (field not sent) leaves it alone.
function image(v: string | undefined): string | null | undefined | false {
  if (v === undefined) return undefined;
  const s = v.trim();
  if (!s) return null;
  if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length <= 40000) return s;
  if (/^https:\/\/[^\s<>"'`]+$/.test(s) && s.length <= 500) return s;
  return false;
}

export async function saveContact(id: string | null, input: ContactInput): Promise<Result> {
  await requireStaff("crm.manage");
  const kind = isContactKind(input.kind) ? input.kind : "person";
  const business = text(input.company_name, 200);
  if (kind !== "person" && !business) return { error: "Enter the business name." };
  // A business with no person's name keeps its business name as the name.
  const first = text(input.first_name, 100) ?? (kind === "business" ? business!.slice(0, 100) : null);
  if (!first) return { error: "Enter a first name." };
  const mail = email(input.email);
  if (mail === false) return { error: "That email address doesn't look right." };
  const photo = kind === "business" ? (input.photo === undefined ? undefined : null) : image(input.photo);
  if (photo === false) return { error: "The photo link must start with https://, or upload an image." };
  const logo = kind === "person" ? (input.logo === undefined ? undefined : null) : image(input.logo);
  if (logo === false) return { error: "The logo link must start with https://, or upload an image." };
  const ext = text(input.phone_ext, 8);
  if (ext && !/^[0-9]{1,8}$/.test(ext)) return { error: "The extension can only be numbers." };
  const count = text(input.locations, 6);
  const locations = count ? Number(count) : null;
  if (locations !== null && !(Number.isInteger(locations) && locations >= 1 && locations <= 100000)) return { error: "Locations must be a whole number from 1 up." };
  const source = input.source === "Other" ? text(input.source_other, 100) : text(input.source, 100);
  const refMail = email(input.ref_email);
  if (refMail === false) return { error: "The referrer's email address doesn't look right." };
  const referral = source === "Referral"
    ? Object.fromEntries(Object.entries({ first_name: text(input.ref_first_name, 100), last_name: text(input.ref_last_name, 100), phone: text(input.ref_phone, 40), email: refMail }).filter(([, v]) => v))
    : {};
  const bizMail = email(input.business_email);
  if (bizMail === false) return { error: "The business email address doesn't look right." };
  // Business line, inbox and industry: only when the form sent them, merged into what's saved.
  let extras: { phones?: LabeledValue[]; emails?: LabeledValue[]; details?: Record<string, string> } = {};
  if (input.kind !== undefined) {
    const supabaseRead = await createClient();
    const { data: prev } = id ? await supabaseRead.from("crm_contacts").select("phones, emails, details").eq("id", id).maybeSingle() : { data: null };
    const details: Record<string, string> = { ...((prev?.details as Record<string, string> | null) ?? {}) };
    const industry = kind === "person" ? null : text(input.industry, 100);
    if (industry) details.industry = industry; else delete details.industry;
    const both = kind === "both";
    extras = {
      details,
      ...(both ? {
        phones: withBusiness(prev?.phones, both ? text(input.business_phone, 40) : null),
        emails: withBusiness(prev?.emails, both ? bizMail : null),
      } : {}),
    };
  }
  const row = {
    ...extras,
    ...(photo === undefined ? {} : { photo }),
    ...(logo === undefined ? {} : { logo }),
    // Business fields only when the form sent them (other callers, like the
    // Redial phone center, don't), so those keep working on an older database.
    ...(input.kind === undefined ? {} : {
      kind, company_name: business, phone_ext: ext, locations: kind === "person" ? null : locations, referral,
      address2: text(input.address2, 100), country: text(input.country, 60),
    }),
    first_name: first, last_name: text(input.last_name, 100), email: mail, phone: text(input.phone, 40), title: text(input.title, 120),
    company_id: ref(input.company_id), source, notes: text(input.notes, 10000), tags: list(input.tags),
    owner_id: ref(input.owner_id), role: isContactRole(input.role) ? input.role : "contact",
    lead_status: isLeadStatus(input.lead_status) ? input.lead_status : input.role === "lead" ? "new" : null,
    interest: text(input.interest, 200), website: text(input.website, 300),
    address: text(input.address, 300), city: text(input.city, 100), state: text(input.state, 100), zip: text(input.zip, 20),
  };
  const supabase = await createClient();
  const { data, error } = id
    ? await supabase.from("crm_contacts").update(row).eq("id", id).select("id").single()
    : await supabase.from("crm_contacts").insert({ ...row, ...(await scopeStamp()) }).select("id").single();
  if (error) return { error: missingColumn(error.message) ? MISSING_COLUMNS : error.message };
  const name = [row.first_name, row.last_name].filter(Boolean).join(" ");
  await adminAudit(supabase, id ? "crm.contact.update" : "crm.contact.create", { type: "crm_contact", id: data.id }, { name, kind });
  if (!id && row.role === "lead" && (await crmScope()).staff) await queueAutomations(supabase, "lead_created", [{ contactId: data.id }]);
  const place = contactPlace(row);
  if (place) after(() => placeContacts(supabase, [{ id: data.id, place }]));
  const cardKept = !id && input.card_photo ? await saveCardImage(supabase, data.id, (await crmScope()).workspaceId, input.card_photo) : true;
  if (id && input.remove_card === "1") {
    const { data: had } = await supabase.from("crm_contacts").select("card_image").eq("id", id).maybeSingle();
    if (had?.card_image) {
      await supabase.from("crm_contacts").update({ card_image: null }).eq("id", id);
      await removeCardImages(supabase, [had.card_image]);
    }
  }
  refresh();
  return { ok: id ? "Saved." : `${name} added.${cardKept ? "" : " The card photo couldn't be kept."}`, id: data.id };
}

export async function deleteContact(id: string): Promise<Result> {
  await requireStaff("crm.manage");
  if (!isUuid(id)) return { error: "Not found." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("crm_contacts").delete().eq("id", id).select("first_name, last_name, card_image").maybeSingle();
  if (error) return { error: error.message };
  if (!data) return { error: "Not found." };
  await removeCardImages(supabase, [data.card_image]);
  const name = [data.first_name, data.last_name].filter(Boolean).join(" ");
  await adminAudit(supabase, "crm.contact.delete", { type: "crm_contact", id }, { name });
  refresh();
  return { ok: `${name} deleted.` };
}

// ---------------------------------------------------------------------------
// Deals
// ---------------------------------------------------------------------------
export type DealInput = {
  title: string; stage: DealStage; value?: string; company_id?: string; contact_id?: string; expected_close?: string;
  next_step?: string; next_step_due?: string; source?: string; lost_reason?: string; notes?: string; owner_id?: string;
  opportunity_type?: string; products?: string;
};

export async function saveDeal(id: string | null, input: DealInput): Promise<Result> {
  await requireStaff("crm.manage");
  const title = text(input.title, 200);
  if (!title) return { error: "Give the deal a name." };
  const value = cents(input.value);
  if (value == null) return { error: "Enter the value in dollars, e.g. 1200." };
  const stage: DealStage = isStage(input.stage) ? input.stage : "new_working";
  const row = {
    title, stage, value_cents: value, ...(id ? {} : { probability: STAGES[stage].prob }),
    company_id: ref(input.company_id), contact_id: ref(input.contact_id), expected_close: date(input.expected_close),
    next_step: text(input.next_step, 300), next_step_due: date(input.next_step_due), source: text(input.source, 100),
    ...("lost_reason" in input ? { lost_reason: text(input.lost_reason, 500) } : {}), notes: text(input.notes, 10000), owner_id: ref(input.owner_id),
    opportunity_type: text(input.opportunity_type, 80), products: list(input.products, 30, 80),
  };
  const supabase = await createClient();
  const { data, error } = id
    ? await supabase.from("crm_deals").update(row).eq("id", id).select("id").single()
    : await supabase.from("crm_deals").insert({ ...row, ...(await scopeStamp()) }).select("id").single();
  if (error) return { error: error.message };
  if (!id && (await crmScope()).staff) await queueAutomations(supabase, "added_to_pipeline", [{ dealId: data.id }]);
  await adminAudit(supabase, id ? "crm.deal.update" : "crm.deal.create", { type: "crm_deal", id: data.id },
    { title, stage: row.stage, value_cents: row.value_cents });
  refresh();
  return { ok: id ? "Saved." : `${title} added.`, id: data.id };
}

// Moves a deal and resets its probability to the stage default. Closing can
// carry the won summary or the lost reason and notes.
export async function moveDeal(id: string, stage: DealStage, outcome?: { won_summary?: string; lost_reason?: string; lost_notes?: string }): Promise<Result> {
  await requireStaff("crm.manage");
  const result = await moveDealStage(await createClient(), id, stage, outcome);
  if (result.ok) refresh();
  return result;
}

export async function deleteDeal(id: string): Promise<Result> {
  await requireStaff("crm.manage");
  if (!isUuid(id)) return { error: "Not found." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("crm_deals").delete().eq("id", id).select("title").maybeSingle();
  if (error) return { error: error.message };
  if (!data) return { error: "Not found." };
  await adminAudit(supabase, "crm.deal.delete", { type: "crm_deal", id }, { title: data.title });
  refresh();
  return { ok: `${data.title} deleted.` };
}

// ---------------------------------------------------------------------------
// Activities
// ---------------------------------------------------------------------------
export async function addActivity(input: {
  kind: ActivityKind; body: string; due?: string; company_id?: string | null; contact_id?: string | null; deal_id?: string | null;
}): Promise<Result> {
  await requireStaff("crm.manage");
  const body = text(input.body, 10000);
  if (!body) return { error: "Write something first." };
  const kind = isActivityKind(input.kind) ? input.kind : "note";
  const row = {
    kind, body, due_at: kind === "task" && date(input.due) ? `${input.due}T12:00:00Z` : null,
    company_id: ref(input.company_id), contact_id: ref(input.contact_id), deal_id: ref(input.deal_id),
  };
  if (!row.company_id && !row.contact_id && !row.deal_id) return { error: "Not attached to a record." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("crm_activities").insert({ ...row, ...(await scopeStamp()) }).select("id").single();
  if (error) return { error: error.message };
  await adminAudit(supabase, "crm.activity.create", { type: "crm_activity", id: data.id },
    { kind, company_id: row.company_id, contact_id: row.contact_id, deal_id: row.deal_id });
  refresh();
  return { ok: "Added.", id: data.id };
}

export async function setActivityDone(id: string, done: boolean): Promise<Result> {
  await requireStaff("crm.manage");
  if (!isUuid(id)) return { error: "Not found." };
  const supabase = await createClient();
  const { error } = await supabase.from("crm_activities").update({ done_at: done ? new Date().toISOString() : null }).eq("id", id);
  if (error) return { error: error.message };
  await adminAudit(supabase, done ? "crm.task.done" : "crm.task.reopen", { type: "crm_activity", id });
  refresh();
  return { ok: done ? "Done." : "Reopened." };
}

export async function deleteActivity(id: string): Promise<Result> {
  await requireStaff("crm.manage");
  if (!isUuid(id)) return { error: "Not found." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("crm_activities").delete().eq("id", id).select("kind").maybeSingle();
  if (error) return { error: error.message };
  if (!data) return { error: "Not found." };
  await adminAudit(supabase, "crm.activity.delete", { type: "crm_activity", id }, { kind: data.kind });
  refresh();
  return { ok: "Deleted." };
}

async function placeOnMap(supabase: Awaited<ReturnType<typeof createClient>>, id: string, address: string) {
  const hit = await geocode(address);
  await supabase.from("crm_companies").update({ latitude: hit?.lat ?? null, longitude: hit?.lng ?? null, geocoded_address: address }).eq("id", id);
}

// Map clients that have an address but no coordinates yet (up to 20 a click,
// about a second each: OpenStreetMap's limit).
export async function geocodeClients(): Promise<Result> {
  await requireStaff("crm.manage");
  const supabase = await createClient();
  const { data } = await supabase.from("crm_companies").select("id, address").not("address", "is", null).is("geocoded_address", null).limit(20);
  let found = 0;
  for (const c of data ?? []) {
    const hit = await geocode(c.address!);
    if (hit) found++;
    await supabase.from("crm_companies").update({ latitude: hit?.lat ?? null, longitude: hit?.lng ?? null, geocoded_address: c.address }).eq("id", c.id);
  }
  refresh();
  return { ok: data?.length ? `Placed ${found} of ${data.length} on the map.` : "Every client with an address is already mapped." };
}

// Contacts and leads on the map: one OpenStreetMap search per distinct
// address (about a second each). Skips addresses already placed; quietly does
// nothing before the 20261123120000 update has run.
async function placeContacts(supabase: Awaited<ReturnType<typeof createClient>>, rows: { id: string; place: string }[]) {
  const { data: placed, error } = await supabase.from("crm_contacts").select("id, geocoded_address").in("id", rows.map((r) => r.id));
  if (error) return 0;
  const done = new Map((placed ?? []).map((r) => [r.id, r.geocoded_address]));
  const groups = new Map<string, string[]>();
  for (const r of rows) if (done.get(r.id) !== r.place) groups.set(r.place, [...(groups.get(r.place) ?? []), r.id]);
  let found = 0;
  for (const [place, ids] of groups) {
    const hit = await geocode(`${place}, USA`);
    if (hit) found += ids.length;
    await supabase.from("crm_contacts").update({ latitude: hit?.lat ?? null, longitude: hit?.lng ?? null, geocoded_address: place }).in("id", ids);
  }
  return found;
}

// "Place on map" on Contacts and Leads: up to 30 addresses a click.
export async function geocodeContacts(): Promise<Result> {
  await requireStaff("crm.manage");
  const supabase = await createClient();
  const { data, error } = await supabase.from("crm_contacts").select("id, address, city, state, zip").is("geocoded_address", null).or("city.not.is.null,zip.not.is.null").limit(2000);
  if (error) return { error: "Run supabase/migrations/20261123120000_crm_contacts_map.sql in Supabase first." };
  const rows = (data ?? []).flatMap((c) => { const place = contactPlace(c); return place ? [{ id: c.id, place }] : []; });
  const places = [...new Set(rows.map((r) => r.place))].slice(0, 30);
  const batch = rows.filter((r) => places.includes(r.place));
  if (!batch.length) return { ok: "Everyone with a city or zip is already on the map." };
  const found = await placeContacts(supabase, batch);
  const left = rows.length - batch.length;
  refresh();
  return { ok: `Placed ${found} of ${batch.length} on the map.${left ? ` ${left} more: click again.` : ""}` };
}
