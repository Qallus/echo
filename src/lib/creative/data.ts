import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Creative } from "./types";

// Redial's own designs (workspace_id null; staff only while Design is built).
// RLS is the real check.
export async function listCreatives(): Promise<Creative[]> {
  const db = await createClient();
  const { data, error } = await db
    .from("creatives")
    .select("id, title, type, status, goal, source, prompt, sizes, tags, brand_kit_id, contact_id, recording_id, current_version_id, scheduled_at, cover_path, created_at, updated_at, contact:crm_contacts(first_name, last_name, company_name), kit:creative_brand_kits(name)")
    .is("workspace_id", null)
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
  return rows.map(({ cover_path, contact, kit, ...r }) => {
    const c = (Array.isArray(contact) ? contact[0] : contact) as { first_name: string | null; last_name: string | null; company_name: string | null } | null;
    const person = [c?.first_name, c?.last_name].filter(Boolean).join(" ");
    const k = (Array.isArray(kit) ? kit[0] : kit) as { name: string } | null;
    return {
      ...r,
      cover: cover_path ? urls.get(cover_path) ?? null : null,
      business: c?.company_name || person || null,
      brandKit: k?.name ?? null,
    } as Creative;
  });
}
