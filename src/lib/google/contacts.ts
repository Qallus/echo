import "server-only";
import type { ImportRow } from "@/lib/crm/import-rows";
import type { ContactAddress, Labeled } from "@/lib/crm/types";
import type { createClient } from "@/lib/supabase/server";
import { accessToken, CONNECTION_COLS, type Connection } from "./oauth";

// Contacts -> Import -> Google Contacts: reads the person's Google contacts
// (read-only, the People API) and turns them into the same rows a phone's
// contacts file gives, so they go through the same review before Import.

type Db = Awaited<ReturnType<typeof createClient>>;
const API = "https://people.googleapis.com/v1";
const PERSON_FIELDS = "names,nicknames,emailAddresses,phoneNumbers,addresses,organizations,biographies,birthdays,urls,photos,memberships";
const MAX_PAGES = 30; // 30,000 contacts (Google's own limit is 25,000)

export async function contactsConnection(db: Db, userId: string): Promise<Connection | null> {
  const { data } = await db.from("account_connections").select(CONNECTION_COLS).eq("user_id", userId).eq("provider", "google_contacts").maybeSingle();
  return (data as Connection | null) ?? null;
}

type Field = { value?: string; type?: string; formattedType?: string; metadata?: { primary?: boolean } };
type Person = {
  names?: { givenName?: string; familyName?: string; middleName?: string; displayName?: string }[];
  nicknames?: { value?: string }[];
  emailAddresses?: Field[];
  phoneNumbers?: (Field & { canonicalForm?: string })[];
  addresses?: (Field & { streetAddress?: string; extendedAddress?: string; city?: string; region?: string; postalCode?: string; country?: string })[];
  organizations?: { name?: string; title?: string; department?: string }[];
  biographies?: { value?: string }[];
  birthdays?: { date?: { year?: number; month?: number; day?: number }; text?: string }[];
  urls?: Field[];
  photos?: { url?: string; default?: boolean }[];
  memberships?: { contactGroupMembership?: { contactGroupResourceName?: string } }[];
};

async function get<T>(token: string, path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(body.error?.message ?? `Google Contacts answered ${res.status}.`);
  }
  return res.json() as Promise<T>;
}

// The person's own groups (labels), by resource name. System groups like
// "My Contacts" and "Starred" are left out.
async function groupNames(token: string): Promise<Map<string, string>> {
  const r = await get<{ contactGroups?: { resourceName: string; name?: string; formattedName?: string; groupType?: string }[] }>(token, "/contactGroups?pageSize=1000");
  return new Map((r.contactGroups ?? []).filter((g) => g.groupType === "USER_CONTACT_GROUP").map((g) => [g.resourceName, g.formattedName || g.name || ""]));
}

const label = (f: Field, fallback: string) => (f.type || f.formattedType || fallback).toLowerCase();
const primaryFirst = <T extends { metadata?: { primary?: boolean } }>(xs: T[] = []) => [...xs].sort((a, b) => Number(!!b.metadata?.primary) - Number(!!a.metadata?.primary));
const pad = (n: number) => String(n).padStart(2, "0");

function toRow(p: Person, groups: Map<string, string>): ImportRow | null {
  const n = p.names?.[0];
  const row: ImportRow = { source: "Google Contacts", details: {} };
  row.first_name = n?.givenName || undefined;
  row.last_name = [n?.middleName, n?.familyName].filter(Boolean).join(" ") || undefined;
  if (!row.first_name && n?.displayName) {
    const [first, ...rest] = n.displayName.trim().split(/\s+/);
    row.first_name = first; row.last_name = rest.join(" ") || undefined;
  }

  const seenPhone = new Set<string>();
  const phones: Labeled[] = primaryFirst(p.phoneNumbers).flatMap((f) => {
    const v = (f.value ?? f.canonicalForm ?? "").trim(), d = v.replace(/\D/g, "").slice(-10);
    if (!v || seenPhone.has(d)) return [];
    seenPhone.add(d);
    return [{ label: label(f, "mobile"), value: v }];
  });
  const emails: Labeled[] = [...new Map(primaryFirst(p.emailAddresses).filter((f) => f.value)
    .map((f) => [f.value!.toLowerCase(), { label: label(f, "home"), value: f.value!.toLowerCase() }])).values()];
  const addresses: ContactAddress[] = primaryFirst(p.addresses).map((a) => ({
    label: label(a, "home"), street: [a.streetAddress, a.extendedAddress].filter(Boolean).join(", "),
    city: a.city ?? "", state: a.region ?? "", zip: a.postalCode ?? "", country: a.country ?? "",
  })).filter((a) => a.street || a.city || a.zip);
  row.phones = phones; row.emails = emails; row.addresses = addresses;
  row.phone = phones[0]?.value; row.email = emails[0]?.value;

  const org = p.organizations?.[0];
  if (org?.name) row.company = org.name;
  if (org?.title) row.title = org.title;
  if (org?.department) row.details!.Department = org.department;
  const note = p.biographies?.map((b) => b.value).filter(Boolean).join("\n");
  if (note) row.notes = note;
  const b = p.birthdays?.find((x) => x.date) ?? p.birthdays?.[0];
  if (b?.date?.month && b.date.day) {
    if (b.date.year) row.birthday = `${b.date.year}-${pad(b.date.month)}-${pad(b.date.day)}`;
    else row.details!.Birthday = `${pad(b.date.month)}-${pad(b.date.day)}`;
  } else if (b?.text) row.details!.Birthday = b.text.slice(0, 300);
  const sites = (p.urls ?? []).map((u) => u.value).filter((v): v is string => Boolean(v));
  if (sites[0]) row.website = sites[0];
  if (sites.length > 1) row.details!["Other websites"] = sites.slice(1).join(", ").slice(0, 300);
  const photo = p.photos?.find((x) => !x.default && x.url)?.url;
  if (photo) row.photo = photo;
  const nick = p.nicknames?.[0]?.value;
  if (nick) row.details!.Nickname = nick.slice(0, 300);
  const tags = (p.memberships ?? []).map((m) => groups.get(m.contactGroupMembership?.contactGroupResourceName ?? "")).filter((g): g is string => Boolean(g));
  if (tags.length) row.tags = [...new Set(tags)].join(", ");

  if (!row.first_name && !row.email && !row.phone) return null;
  if (!row.first_name) row.first_name = row.email?.split("@")[0] ?? row.phone;
  return row;
}

// Every contact in the person's Google account ("Other contacts", the ones
// Gmail saves on its own, aren't included).
export async function readGoogleContacts(db: Db, c: Connection): Promise<ImportRow[]> {
  const token = await accessToken(db, c);
  const groups = await groupNames(token);
  const rows: ImportRow[] = [];
  let pageToken = "";
  for (let i = 0; i < MAX_PAGES; i++) {
    const r = await get<{ connections?: Person[]; nextPageToken?: string }>(token,
      `/people/me/connections?personFields=${PERSON_FIELDS}&pageSize=1000&sortOrder=FIRST_NAME_ASCENDING${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`);
    for (const p of r.connections ?? []) { const row = toRow(p, groups); if (row) rows.push(row); }
    if (!r.nextPageToken) break;
    pageToken = r.nextPageToken;
  }
  return rows;
}
