import "server-only";
import { createHmac } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { decryptKey } from "@/lib/ai/keys";
import { publicHost } from "@/lib/flows/http";
import { CALL_FIELDS, RECORDING_FIELDS } from "./v1";

// Sends queued webhooks (webhook_deliveries). Called right away by the
// database (/api/webhooks/out, shared secret) and by the 5-minute cron for
// retries. Each is signed: Redial-Signature: t=<unix>,v1=<hex HMAC-SHA256 of
// "t.body">. The details are read when it's sent, so they're current.

// Minutes to wait after each failed try; then it's marked failed (about a day).
const WAIT = [1, 5, 30, 120, 360, 900];

type Row = {
  id: string; event: string; payload: Record<string, unknown>; attempts: number; created_at: string;
  webhook_endpoints: { url: string; secret: string; workspace_id: string; created_by: string; active: boolean; removed_at: string | null };
};

export const signWebhook = (secret: string, t: number, body: string) => createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");

async function details(db: SupabaseClient, r: Row): Promise<Record<string, unknown> | null> {
  const e = r.webhook_endpoints;
  if (r.event === "call.completed") {
    return (await db.from("redial_calls").select(CALL_FIELDS).eq("id", r.payload.call_id).eq("owner_id", e.created_by).maybeSingle()).data;
  }
  if (r.event === "recording.ready") {
    return (await db.from("recordings").select(RECORDING_FIELDS).eq("id", r.payload.recording_id).eq("workspace_id", e.workspace_id).is("deleted_at", null).maybeSingle()).data;
  }
  return r.payload;
}

// The endpoint's maker must still run the workspace and not be suspended.
async function allowed(db: SupabaseClient, r: Row) {
  const e = r.webhook_endpoints;
  if (!e.active || e.removed_at) return false;
  const [{ data: member }, { data: profile }] = await Promise.all([
    db.from("workspace_members").select("role").eq("workspace_id", e.workspace_id).eq("user_id", e.created_by).in("role", ["owner", "admin"]).maybeSingle(),
    db.from("profiles").select("suspended_at").eq("id", e.created_by).maybeSingle(),
  ]);
  return Boolean(member) && !profile?.suspended_at;
}

async function post(r: Row, data: Record<string, unknown>): Promise<{ status: number | null; error: string | null }> {
  const e = r.webhook_endpoints;
  const body = JSON.stringify({ id: r.id, type: r.event, created_at: r.created_at, workspace_id: e.workspace_id, data });
  const t = Math.floor(Date.now() / 1000);
  try {
    const url = new URL(e.url);
    if (!(await publicHost(url))) return { status: null, error: "The address isn't a public https address." };
    const res = await fetch(url, {
      method: "POST", body, redirect: "manual", signal: AbortSignal.timeout(8000),
      headers: { "content-type": "application/json", "user-agent": "Redial-Webhooks/1", "redial-event": r.event, "redial-signature": `t=${t},v1=${signWebhook(decryptKey(e.secret), t, body)}` },
    });
    await res.body?.cancel().catch(() => {});
    return res.status >= 200 && res.status < 300 ? { status: res.status, error: null } : { status: res.status, error: `Answered ${res.status}.` };
  } catch (err) {
    return { status: null, error: err instanceof Error && err.name === "TimeoutError" ? "No answer within 8 seconds." : "Couldn't connect." };
  }
}

async function deliver(db: SupabaseClient, r: Row): Promise<boolean> {
  // Claim it: only one sender gets the row, and a crash retries in 2 minutes.
  const { data: claimed } = await db.from("webhook_deliveries").update({ attempts: r.attempts + 1, next_attempt_at: new Date(Date.now() + 120_000).toISOString() })
    .eq("id", r.id).eq("status", "pending").eq("attempts", r.attempts).select("id");
  if (!claimed?.length) return false;
  const data = (await allowed(db, r)) ? await details(db, r) : null;
  if (!data) {
    await db.from("webhook_deliveries").update({ status: "failed", error: "Turned off, or the item is gone." }).eq("id", r.id);
    return false;
  }
  const res = await post(r, data);
  const wait = WAIT[r.attempts];
  await db.from("webhook_deliveries").update(
    !res.error ? { status: "sent", response_status: res.status, error: null, sent_at: new Date().toISOString() }
      : { status: wait ? "pending" : "failed", response_status: res.status, error: res.error, ...(wait ? { next_attempt_at: new Date(Date.now() + wait * 60_000).toISOString() } : {}) },
  ).eq("id", r.id);
  return !res.error;
}

/** Sends everything due, up to a time budget. Returns how many were accepted. */
export async function sendDueWebhooks(db: SupabaseClient, budgetMs = 30_000): Promise<number> {
  const stop = Date.now() + budgetMs;
  let sent = 0;
  while (Date.now() < stop) {
    const { data } = await db.from("webhook_deliveries")
      .select("id, event, payload, attempts, created_at, webhook_endpoints!inner(url, secret, workspace_id, created_by, active, removed_at)")
      .eq("status", "pending").lte("next_attempt_at", new Date().toISOString()).order("next_attempt_at").limit(10);
    const rows = (data ?? []) as unknown as Row[];
    if (!rows.length) break;
    sent += (await Promise.all(rows.map((r) => deliver(db, r)))).filter(Boolean).length;
  }
  return sent;
}

/** The delivery log keeps 30 days. */
export const pruneWebhooks = (db: SupabaseClient) =>
  db.from("webhook_deliveries").delete().lt("created_at", new Date(Date.now() - 30 * 86_400_000).toISOString());
