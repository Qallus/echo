import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { secret } from "@/lib/secrets";
import { analyticsConnection, googleAccess, serviceKey } from "./google-service";

// Google Analytics 4 -> ga4_daily and ga4_rows, through the Google Analytics
// Data API, signed in with a staff member's "Connect with Google" or Redial's
// Google service account (see google-service.ts). Only visitors who accepted analytics cookies are in GA4, so its
// counts run below the site's own cookie-free analytics.
// The first sync goes back 90 days; later ones re-copy the last 3 days (GA4
// keeps adjusting recent days), at most every 6 hours from the cron.

const SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
const API = "https://analyticsdata.googleapis.com/v1beta";

export type Ga4Dimension = "page" | "source" | "country" | "city" | "device" | "event";

// Each breakdown: GA4's dimension, then the metrics stored as users, sessions, count.
const BREAKDOWNS: { dimension: Ga4Dimension; ga: string; metrics: [string, string, string] }[] = [
  { dimension: "page", ga: "pagePath", metrics: ["activeUsers", "sessions", "screenPageViews"] },
  { dimension: "source", ga: "sessionSourceMedium", metrics: ["activeUsers", "sessions", "keyEvents"] },
  { dimension: "country", ga: "country", metrics: ["activeUsers", "sessions", "engagedSessions"] },
  { dimension: "city", ga: "city", metrics: ["activeUsers", "sessions", "engagedSessions"] },
  { dimension: "device", ga: "deviceCategory", metrics: ["activeUsers", "sessions", "engagedSessions"] },
  { dimension: "event", ga: "eventName", metrics: ["activeUsers", "eventCount", "eventCount"] },
];

const DAILY = ["activeUsers", "newUsers", "sessions", "engagedSessions", "screenPageViews", "averageSessionDuration", "keyEvents"];

// What the tab shows: the signed-in staff member's own connection (any status,
// so a lapsed one offers Reconnect), else the service account.
export async function ga4Config(db: SupabaseClient) {
  const key = await serviceKey();
  const { data: conn } = await db.from("account_connections").select("account_email, status, last_error").eq("provider", "google_analytics").maybeSingle();
  return {
    property: ((await secret("GA4_PROPERTY_ID")) || "394710303").replace(/^properties\//, "").trim(),
    connection: conn as { account_email: string | null; status: "active" | "error"; last_error: string | null } | null,
    serviceEmail: key?.client_email ?? null,
  };
}

const propertyId = async () => ((await secret("GA4_PROPERTY_ID")) || "394710303").replace(/^properties\//, "").trim();

type Row = { dimensionValues: { value: string }[]; metricValues: { value: string }[] };

class Ga4Error extends Error {}

async function report(token: string, property: string, body: object, via: "connection" | "service"): Promise<Row[]> {
  const out: Row[] = [];
  for (let offset = 0; offset < 250_000; offset += 25_000) {
    const res = await fetch(`${API}/properties/${property}:runReport`, {
      method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, cache: "no-store",
      body: JSON.stringify({ ...body, limit: 25_000, offset }),
    });
    const j = (await res.json().catch(() => ({}))) as { rows?: Row[]; rowCount?: number; error?: { message?: string } };
    if (!res.ok) {
      const msg = j.error?.message ?? `Google Analytics said ${res.status}`;
      if (res.status === 403 && /has not been used|is disabled/i.test(msg)) throw new Ga4Error("Turn on the Google Analytics Data API in Redial's Google Cloud project, then try again in a few minutes.");
      if (res.status === 403) throw new Ga4Error(via === "connection"
        ? `${msg}. The Google account you connected needs access to property ${property} in Google Analytics.`
        : `${msg}. Add the service account as a Viewer in Google Analytics -> Admin -> Property access management, or click Connect with Google.`);
      throw new Ga4Error(msg);
    }
    out.push(...(j.rows ?? []));
    if (out.length >= (j.rowCount ?? 0) || (j.rows ?? []).length < 25_000) break;
  }
  return out;
}

const isoDay = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
const int = (v: string | undefined) => Math.round(Number(v ?? 0)) || 0;

export async function syncGa4(db: SupabaseClient, opts: { force?: boolean; system?: boolean } = {}): Promise<{ days?: number; rows?: number; error?: string; skipped?: boolean }> {
  const property = await propertyId();
  // The cron stays quiet until there's a way in.
  if (opts.system && !(await serviceKey()) && !(await analyticsConnection(db, { system: true }))) return { skipped: true };
  if (!/^\d{5,15}$/.test(property)) return { error: "The GA4 property ID should be a number (Admin -> Property details in Google Analytics)." };
  const { data: last } = await db.from("ga4_daily").select("synced_at").order("synced_at", { ascending: false }).limit(1).maybeSingle();
  if (!opts.force && last?.synced_at && Date.now() - new Date(last.synced_at).getTime() < 6 * 3600_000) return { skipped: true };
  const dateRanges = [{ startDate: last ? "3daysAgo" : "90daysAgo", endDate: "today" }];

  const access = await googleAccess(db, SCOPE, { system: opts.system });
  if ("error" in access) return { error: access.error };
  const { token, via } = access;
  try {
    // Every day in the window comes back (keepEmptyRows), which also tells us
    // exactly which days, in the property's time zone, are being replaced.
    const daily = await report(token, property, { dateRanges, dimensions: [{ name: "date" }], metrics: DAILY.map((name) => ({ name })), keepEmptyRows: true }, via);
    if (!daily.length) return { days: 0, rows: 0 };
    const now = new Date().toISOString();
    const days = daily.map((r) => {
      const m = r.metricValues.map((v) => v.value);
      return {
        day: isoDay(r.dimensionValues[0].value), active_users: int(m[0]), new_users: int(m[1]), sessions: int(m[2]), engaged_sessions: int(m[3]),
        page_views: int(m[4]), session_seconds: Math.round(Number(m[5] ?? 0) * 100) / 100 || 0, key_events: int(m[6]), synced_at: now,
      };
    });
    const first = days.reduce((a, d) => (d.day < a ? d.day : a), days[0].day);
    const lastDay = days.reduce((a, d) => (d.day > a ? d.day : a), days[0].day);

    const breakdowns = await Promise.all(BREAKDOWNS.map(async (b) => {
      const rows = await report(token, property, { dateRanges, dimensions: [{ name: "date" }, { name: b.ga }], metrics: [...new Set(b.metrics)].map((name) => ({ name })) }, via);
      const names = [...new Set(b.metrics)];
      return rows.map((r) => {
        const v = (metric: string) => int(r.metricValues[names.indexOf(metric)]?.value);
        return { day: isoDay(r.dimensionValues[0].value), dimension: b.dimension, value: (r.dimensionValues[1].value || "(not set)").slice(0, 500), users: v(b.metrics[0]), sessions: v(b.metrics[1]), count: v(b.metrics[2]) };
      });
    }));
    // The event breakdown has no sessions; keep it at 0 rather than repeating the count.
    const rows = breakdowns.flat().map((r) => (r.dimension === "event" ? { ...r, sessions: 0 } : r));

    const { error: e1 } = await db.from("ga4_daily").upsert(days, { onConflict: "day" });
    if (e1) return { error: e1.message };
    const { error: e2 } = await db.from("ga4_rows").delete().gte("day", first).lte("day", lastDay);
    if (e2) return { error: e2.message };
    for (let i = 0; i < rows.length; i += 1000) {
      const { error } = await db.from("ga4_rows").upsert(rows.slice(i, i + 1000), { onConflict: "day,dimension,value" });
      if (error) return { error: error.message };
    }
    return { days: days.length, rows: rows.length };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Google Analytics sync failed." };
  }
}
