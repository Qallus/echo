import "server-only";
import { createSign } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { accessToken, CONNECTION_COLS, GoogleAuthError, type Connection } from "@/lib/google/oauth";
import { secret } from "@/lib/secrets";

// How the Analytics syncs (Search Console and Google Analytics 4) sign in to
// Google, read-only:
//  1. A staff member's "Connect with Google" sign-in (account_connections,
//     provider google_analytics), when there is one. Their own access to GA4
//     and Search Console is what the sync can read.
//  2. Otherwise Redial's Google service account (the JSON key saved in Admin ->
//     Settings -> Integrations -> Google Workspace), whose email must be added
//     as a user in Search Console and a Viewer in GA4.

export type ServiceKey = { client_email: string; private_key: string };

export async function serviceKey(): Promise<ServiceKey | null> {
  try {
    const k = JSON.parse((await secret("GOOGLE_WORKSPACE_SERVICE_ACCOUNT")) ?? "");
    return k.client_email && k.private_key ? k : null;
  } catch {
    return null;
  }
}

export async function serviceToken(key: ServiceKey, scope: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: key.client_email, scope, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
  const sig = createSign("RSA-SHA256").update(unsigned).sign(key.private_key, "base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, cache: "no-store",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${sig}` }),
  });
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; error_description?: string };
  if (!j.access_token) throw new Error(`Google sign-in failed: ${j.error_description ?? res.status}`);
  return j.access_token;
}

// YYYY-MM-DD, offset in days from today (UTC).
export const dayOffset = (offset: number) => new Date(Date.now() + offset * 86400_000).toISOString().slice(0, 10);

export type GoogleAccess = { token: string; via: "connection" | "service"; email: string };

// The staff member's connection: under RLS a signed-in staff member only sees
// their own; the cron (service role, system: true) takes the newest active one
// made by current staff.
export async function analyticsConnection(db: SupabaseClient, opts: { system?: boolean } = {}): Promise<Connection | null> {
  const { data } = await db.from("account_connections").select(CONNECTION_COLS).eq("provider", "google_analytics").eq("status", "active").order("updated_at", { ascending: false }).limit(10);
  const list = (data ?? []) as Connection[];
  if (!opts.system) return list[0] ?? null;
  if (!list.length) return null;
  const { data: staff } = await db.from("platform_staff").select("user_id").in("user_id", list.map((c) => c.user_id)).neq("role", "agent");
  const ok = new Set((staff ?? []).map((s) => s.user_id as string));
  return list.find((c) => ok.has(c.user_id)) ?? null;
}

export async function googleAccess(db: SupabaseClient, scope: string, opts: { system?: boolean } = {}): Promise<GoogleAccess | { error: string }> {
  const c = await analyticsConnection(db, opts);
  if (c) {
    try {
      return { token: await accessToken(db as Parameters<typeof accessToken>[0], c), via: "connection", email: c.account_email ?? "your Google account" };
    } catch (e) {
      if (e instanceof GoogleAuthError && e.code === "invalid_grant") return { error: "Google access was removed or expired. Click Reconnect Google." };
      return { error: e instanceof Error ? e.message : "Google sign-in failed." };
    }
  }
  const key = await serviceKey();
  if (!key) return { error: "Click Connect with Google, or add Redial's Google service account key in Admin -> Settings -> Integrations -> Google Workspace." };
  try {
    return { token: await serviceToken(key, scope), via: "service", email: key.client_email };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Google sign-in failed." };
  }
}
