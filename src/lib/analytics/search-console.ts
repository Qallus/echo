import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { secret } from "@/lib/secrets";
import { dayOffset as day, serviceKey, serviceToken } from "./google-service";

// Google Search Console -> search_console_rows (by day, search term and page).
// Signs in as Redial's Google service account (the JSON key saved in
// Admin -> Settings -> Integrations -> Google Workspace), which must be added
// as a user on the redial.si property in Search Console. Read-only scope.
// Google's numbers lag about 2 days; the daily job copies the last few days,
// and the first sync goes back 90 days.

const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";

export async function searchConsoleConfig() {
  const key = await serviceKey();
  return { key, property: (await secret("SEARCH_CONSOLE_PROPERTY")) || "sc-domain:redial.si", email: key?.client_email ?? null };
}

export async function syncSearchConsole(db: SupabaseClient, opts: { force?: boolean } = {}): Promise<{ rows?: number; error?: string; skipped?: boolean }> {
  const { key, property } = await searchConsoleConfig();
  if (!key) return { error: "Add Redial's Google service account key in Admin -> Settings -> Integrations -> Google." };
  const { data: last } = await db.from("search_console_rows").select("day").order("day", { ascending: false }).limit(1).maybeSingle();
  // Daily: skip when the newest day Google has is already here.
  if (!opts.force && last?.day && last.day >= day(-3)) return { skipped: true };
  const start = last?.day ? day(-6) : day(-90);
  const end = day(-1);
  try {
    const token = await serviceToken(key, SCOPE);
    let total = 0;
    for (let startRow = 0; startRow < 100000; startRow += 25000) {
      const res = await fetch(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`, {
        method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, cache: "no-store",
        body: JSON.stringify({ startDate: start, endDate: end, dimensions: ["date", "query", "page"], rowLimit: 25000, startRow, dataState: "final" }),
      });
      const j = (await res.json().catch(() => ({}))) as { rows?: { keys: string[]; clicks: number; impressions: number; position: number }[]; error?: { message?: string } };
      if (!res.ok) {
        const msg = j.error?.message ?? `Search Console said ${res.status}`;
        return { error: res.status === 403 ? `${msg}. Add the service account as a user on ${property} in Search Console.` : msg };
      }
      const rows = (j.rows ?? []).map((r) => ({
        day: r.keys[0], query: r.keys[1].slice(0, 300), page: r.keys[2].slice(0, 500),
        clicks: Math.round(r.clicks), impressions: Math.round(r.impressions), position: Math.round(r.position * 100) / 100,
      }));
      for (let i = 0; i < rows.length; i += 500) {
        const { error } = await db.from("search_console_rows").upsert(rows.slice(i, i + 500), { onConflict: "day,query,page" });
        if (error) return { error: error.message };
      }
      total += rows.length;
      if ((j.rows ?? []).length < 25000) break;
    }
    return { rows: total };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Search Console sync failed." };
  }
}
