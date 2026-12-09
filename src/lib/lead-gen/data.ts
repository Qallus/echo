import "server-only";
import { lookupsFor } from "@/lib/prospects/data";
import { createClient } from "@/lib/supabase/server";
import type { Fingerprint, LeadGenResult, LeadGenSearch } from "./types";

// Lead Gen reads (RLS: staff with crm.view). Empty lists until the
// 20261209100000_lead_gen.sql update has run.

export async function listFingerprints(): Promise<Fingerprint[]> {
  const db = await createClient();
  const { data } = await db.from("lead_gen_fingerprints").select("id, slug, name, category, patterns, active, built_in").order("name");
  return (data ?? []) as Fingerprint[];
}

export async function listSearches(): Promise<LeadGenSearch[]> {
  const db = await createClient();
  const { data } = await db.from("lead_gen_searches").select("*").is("workspace_id", null).order("updated_at", { ascending: false }).limit(200);
  return (data ?? []) as LeadGenSearch[];
}

export async function listResults(): Promise<LeadGenResult[]> {
  const db = await createClient();
  const { data } = await db.from("lead_gen_results").select("*").is("workspace_id", null).order("created_at", { ascending: false }).limit(3000);
  const rows = (data ?? []) as LeadGenResult[];
  const lookups = await lookupsFor(db, [...new Set(rows.map((r) => r.phone_e164).filter((p): p is string => Boolean(p)))]);
  return rows.map((r) => {
    const l = r.phone_e164 ? lookups.get(r.phone_e164) : undefined;
    return { ...r, rating: r.rating == null ? null : Number(r.rating), lookup: l ? { line_type: l.line_type, carrier_name: l.carrier_name, caller_name: l.caller_name } : null };
  });
}
