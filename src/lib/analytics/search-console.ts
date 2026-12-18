import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { secret } from "@/lib/secrets";
import { analyticsConnection, dayOffset as day, googleAccess, serviceKey } from "./google-service";

// Google Search Console -> search_console_rows (by day, search term and page).
// Signs in with a staff member's "Connect with Google", or Redial's Google
// service account added as a user on the property (see google-service.ts).
// Read-only scope.
// Google's numbers lag about 2 days; the daily job copies the last few days,
// and the first sync goes back 90 days.

const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";

export async function searchConsoleConfig(db: SupabaseClient) {
  const key = await serviceKey();
  const { data: conn } = await db.from("account_connections").select("account_email, status, last_error").eq("provider", "google_analytics").maybeSingle();
  return {
    property: (await secret("SEARCH_CONSOLE_PROPERTY")) || "sc-domain:redial.si",
    connection: conn as { account_email: string | null; status: "active" | "error"; last_error: string | null } | null,
    serviceEmail: key?.client_email ?? null,
  };
}

export async function syncSearchConsole(db: SupabaseClient, opts: { force?: boolean; system?: boolean } = {}): Promise<{ rows?: number; error?: string; skipped?: boolean }> {
  const property = (await secret("SEARCH_CONSOLE_PROPERTY")) || "sc-domain:redial.si";
  // The cron stays quiet until there's a way in.
  if (opts.system && !(await serviceKey()) && !(await analyticsConnection(db, { system: true }))) return { skipped: true };
  const { data: last } = await db.from("search_console_rows").select("day").order("day", { ascending: false }).limit(1).maybeSingle();
  // Daily: skip when the newest day Google has is already here.
  if (!opts.force && last?.day && last.day >= day(-3)) return { skipped: true };
  const start = last?.day ? day(-6) : day(-90);
  const end = day(-1);
  const access = await googleAccess(db, SCOPE, { system: opts.system });
  if ("error" in access) return { error: access.error };
  const { token, via } = access;
  try {
    let total = 0;
    for (let startRow = 0; startRow < 100000; startRow += 25000) {
      const res = await fetch(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`, {
        method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, cache: "no-store",
        body: JSON.stringify({ startDate: start, endDate: end, dimensions: ["date", "query", "page"], rowLimit: 25000, startRow, dataState: "final" }),
      });
      const j = (await res.json().catch(() => ({}))) as { rows?: { keys: string[]; clicks: number; impressions: number; position: number }[]; error?: { message?: string } };
      if (!res.ok) {
        const msg = j.error?.message ?? `Search Console said ${res.status}`;
        if (res.status === 403 && /has not been used|is disabled/i.test(msg)) return { error: "Turn on the Google Search Console API in Redial's Google Cloud project, then try again in a few minutes." };
        if (res.status === 403) return { error: via === "connection" ? `${msg}. The Google account you connected needs access to ${property} in Search Console.` : `${msg}. Add the service account as a user on ${property} in Search Console, or click Connect with Google.` };
        return { error: msg };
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
