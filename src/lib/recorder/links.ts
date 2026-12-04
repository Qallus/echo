import type { SupabaseClient } from "@supabase/supabase-js";
import type { ComboOption } from "@/components/ui/multi-combobox";

// Recording types (picked when saving) and links from a recording to a
// contact, deal, plan or doc (the recording_attachments table). Every query
// runs as the signed-in person, so RLS decides what they can see and link.

export const RECORDING_TYPES = [
  { id: "adaptive", label: "Meeting / call", hint: "A general summary with key points and action items." },
  { id: "feature-request", label: "Feature request", hint: "A spec to build from: screens, data and rules." },
  { id: "bug-report", label: "Bug report", hint: "What broke, where, and how to repeat it." },
  { id: "sales-call", label: "Sales / client call", hint: "Needs, objections, pricing and next steps." },
] as const;
export type RecordingType = (typeof RECORDING_TYPES)[number]["id"];
// Saved as recordings.summary_template; null means Adaptive.
export const templateFor = (t: RecordingType) => (t === "adaptive" ? null : t);
export const typeLabel = (template: string | null | undefined) =>
  RECORDING_TYPES.find((t) => t.id === (template ?? "adaptive"))?.label ?? null;

export type LinkType = "contact" | "deal" | "plan" | "workspace_doc";
// group: the heading in the picker; kind: one item of it ("Lead", "Deal"...).
export type Linked = { type: LinkType; id: string; label: string; group: string; kind: string; href: string };

const ROLE_GROUP: Record<string, string> = { contact: "Contacts", lead: "Leads", client: "Clients", prospect: "Prospects", partner: "Partners" };
const ROLE_KIND: Record<string, string> = { contact: "Contact", lead: "Lead", client: "Client", prospect: "Prospect", partner: "Partner" };
const GROUP_ORDER = ["Contacts", "Leads", "Clients", "Prospects", "Partners", "Pipeline", "Plans and projects", "Workspace docs"];
const MAX = 500;

type Contact = { id: string; first_name: string | null; last_name: string | null; company_name: string | null; email: string | null; role: string | null };
const contactName = (c: Contact) =>
  [c.first_name, c.last_name].filter(Boolean).join(" ") || c.company_name || c.email || "Unnamed contact";

const asLinked = {
  contact: (c: Contact): Linked => ({
    type: "contact", id: c.id, label: contactName(c), group: ROLE_GROUP[c.role ?? "contact"] ?? "Contacts", kind: ROLE_KIND[c.role ?? "contact"] ?? "Contact",
    href: `/admin/contacts/${c.id}`,
  }),
  deal: (d: { id: string; title: string | null }): Linked => ({ type: "deal", id: d.id, label: d.title || "Untitled deal", group: "Pipeline", kind: "Deal", href: `/admin/pipeline/${d.id}` }),
  plan: (p: { id: string; name: string | null }): Linked => ({ type: "plan", id: p.id, label: p.name || "Untitled plan", group: "Plans and projects", kind: "Plan", href: `/admin/plans/${p.id}` }),
  workspace_doc: (d: { id: string; title: string | null }): Linked => ({ type: "workspace_doc", id: d.id, label: d.title || "Untitled doc", group: "Workspace docs", kind: "Doc", href: `/admin/workspace/${d.id}` }),
};

const CONTACT_COLS = "id, first_name, last_name, company_name, email, role";

// Everything this person can link to, newest first in each group.
export async function loadLinkTargets(supabase: SupabaseClient): Promise<Linked[]> {
  const [c, d, p, w] = await Promise.all([
    supabase.from("crm_contacts").select(CONTACT_COLS).order("updated_at", { ascending: false }).limit(MAX),
    supabase.from("crm_deals").select("id, title").order("updated_at", { ascending: false }).limit(MAX),
    supabase.from("plans").select("id, name").order("updated_at", { ascending: false }).limit(MAX),
    supabase.from("workspace_docs").select("id, title").order("updated_at", { ascending: false }).limit(MAX),
  ]);
  const all = [
    ...(c.data ?? []).map(asLinked.contact), ...(d.data ?? []).map(asLinked.deal),
    ...(p.data ?? []).map(asLinked.plan), ...(w.data ?? []).map(asLinked.workspace_doc),
  ];
  return all.sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));
}

export const linkKey = (l: { type: string; id: string }) => `${l.type}:${l.id}`;
export const toOptions = (targets: Linked[]): ComboOption[] => targets.map((t) => ({ value: linkKey(t), label: t.label, group: t.group }));

// A recording's links, with names. Links to items this person can't see are left out.
export async function loadRecordingLinks(supabase: SupabaseClient, recordingId: string): Promise<Linked[]> {
  const { data } = await supabase.from("recording_attachments").select("target_type, target_id").eq("recording_id", recordingId).order("created_at");
  if (!data?.length) return [];
  const ids = (t: LinkType) => data.filter((r) => r.target_type === t).map((r) => r.target_id as string);
  const q = <T,>(t: LinkType, run: (ids: string[]) => PromiseLike<{ data: T[] | null }>) => (ids(t).length ? run(ids(t)) : Promise.resolve({ data: [] as T[] }));
  const [c, d, p, w] = await Promise.all([
    q<Contact>("contact", (i) => supabase.from("crm_contacts").select(CONTACT_COLS).in("id", i)),
    q<{ id: string; title: string | null }>("deal", (i) => supabase.from("crm_deals").select("id, title").in("id", i)),
    q<{ id: string; name: string | null }>("plan", (i) => supabase.from("plans").select("id, name").in("id", i)),
    q<{ id: string; title: string | null }>("workspace_doc", (i) => supabase.from("workspace_docs").select("id, title").in("id", i)),
  ]);
  const found = new Map<string, Linked>();
  for (const l of [...(c.data ?? []).map(asLinked.contact), ...(d.data ?? []).map(asLinked.deal), ...(p.data ?? []).map(asLinked.plan), ...(w.data ?? []).map(asLinked.workspace_doc)]) found.set(linkKey(l), l);
  return data.map((r) => found.get(`${r.target_type}:${r.target_id}`)).filter((l): l is Linked => Boolean(l));
}

// Makes the recording's links match `keys` ("contact:<id>", ...).
export async function setRecordingLinks(supabase: SupabaseClient, recordingId: string, keys: string[]): Promise<void> {
  const want = new Set(keys);
  const { data: have, error } = await supabase.from("recording_attachments").select("id, target_type, target_id").eq("recording_id", recordingId);
  if (error) throw new Error(error.message);
  const haveKeys = new Set((have ?? []).map((h) => `${h.target_type}:${h.target_id}`));
  const drop = (have ?? []).filter((h) => !want.has(`${h.target_type}:${h.target_id}`)).map((h) => h.id);
  const add = keys.filter((k) => !haveKeys.has(k)).map((k) => {
    const [target_type, target_id] = k.split(":");
    return { recording_id: recordingId, target_type, target_id };
  });
  if (drop.length) {
    const { error: e } = await supabase.from("recording_attachments").delete().in("id", drop);
    if (e) throw new Error(e.message);
  }
  if (add.length) {
    const { error: e } = await supabase.from("recording_attachments").insert(add);
    if (e) throw new Error(e.message);
  }
}
