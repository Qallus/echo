import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashApiKey, isApiKey } from "./keys";

// The REST API (/api/v1), for workspace API keys (Developer -> API keys).
// Requests have no user session, so this uses the service-role client (the
// documented exception in lib/supabase/admin.ts). Because that bypasses RLS,
// EVERY query here is limited by hand: recordings, transcripts, summaries and
// action items to the key's workspace, calls to lines owned by the person who
// made the key (and only when the key includes calls). A key stops working
// when it's revoked, when its maker is no longer an owner or admin of the
// workspace, or when their account is suspended.

export type ApiKeyInfo = { id: string; workspace_id: string; created_by: string; access: "read" | "write"; include_calls: boolean };
export type ApiAuth = { key: ApiKeyInfo; db: SupabaseClient };

export const apiError = (status: number, code: string, message: string, headers?: HeadersInit) =>
  Response.json({ error: { code, message } }, { status, headers });
export const apiJson = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });

// 60 requests per key per minute (in memory, per server process).
const LIMIT = 60;
const hits = new Map<string, { n: number; reset: number }>();
function limited(id: string): number | null {
  const now = Date.now();
  const h = hits.get(id);
  if (!h || h.reset <= now) { hits.set(id, { n: 1, reset: now + 60_000 }); return null; }
  h.n += 1;
  return h.n > LIMIT ? Math.ceil((h.reset - now) / 1000) : null;
}

export async function authenticate(req: Request, need: "read" | "write" = "read"): Promise<ApiAuth | Response> {
  const bearer = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1] ?? "";
  if (!isApiKey(bearer)) return apiError(401, "unauthorized", "Send your API key as Authorization: Bearer rdl_…");
  const db = createAdminClient();
  const { data: key } = await db.from("api_keys").select("id, workspace_id, created_by, access, include_calls, last_used_at")
    .eq("key_hash", hashApiKey(bearer)).is("revoked_at", null).maybeSingle();
  if (!key) return apiError(401, "unauthorized", "This API key isn't valid or was revoked.");
  const [{ data: member }, { data: profile }] = await Promise.all([
    db.from("workspace_members").select("role").eq("workspace_id", key.workspace_id).eq("user_id", key.created_by).in("role", ["owner", "admin"]).maybeSingle(),
    db.from("profiles").select("suspended_at").eq("id", key.created_by).maybeSingle(),
  ]);
  if (!member || profile?.suspended_at) return apiError(401, "unauthorized", "This API key's owner no longer has access to the workspace.");
  const wait = limited(key.id);
  if (wait) return apiError(429, "rate_limited", `Too many requests. Try again in ${wait} seconds.`, { "retry-after": String(wait) });
  if (need === "write" && key.access !== "write") return apiError(403, "forbidden", "This API key is read-only.");
  if (!key.last_used_at || Date.now() - new Date(key.last_used_at).getTime() > 5 * 60_000) {
    void db.from("api_keys").update({ last_used_at: new Date().toISOString() }).eq("id", key.id).then(() => undefined, () => undefined);
  }
  return { key: key as ApiKeyInfo, db };
}

// ---------------------------------------------------------------- paging
export function pageParams(url: URL) {
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || 25));
  let cursor: { t: string; id: string } | null = null;
  try {
    const raw = url.searchParams.get("cursor");
    if (raw) { const c = JSON.parse(Buffer.from(raw, "base64url").toString()); if (typeof c.t === "string" && typeof c.id === "string" && UUID.test(c.id) && !Number.isNaN(Date.parse(c.t))) cursor = c; }
  } catch { /* bad cursor: start from the top */ }
  return { limit, cursor };
}
export const nextCursor = <T extends { id: string }>(rows: T[], limit: number, time: (r: T) => string) =>
  rows.length > limit ? Buffer.from(JSON.stringify({ t: time(rows[limit - 1]), id: rows[limit - 1].id })).toString("base64url") : null;
// "created_at < t, or the same time and an earlier id", newest first.
export const before = (col: string, c: { t: string; id: string }) => {
  const t = new Date(c.t).toISOString(); // normalised, then quoted for PostgREST
  return `${col}.lt."${t}",and(${col}.eq."${t}",id.lt.${c.id})`;
};

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const sinceParam = (url: URL, name: string) => {
  const v = url.searchParams.get(name);
  return v && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null;
};

// ---------------------------------------------------------------- shapes
export const RECORDING_FIELDS = "id, title, folder_id, source, status, duration_sec, created_at, updated_at";
export const CALL_FIELDS = "id, line_id, direction, from_number, to_number, caller_name, caller_id_name, status, category, urgency, purpose, summary, message, callback_number, duration_seconds, started_at, ended_at, verdict, recording_id";

/** A recording in the key's workspace (not trashed), or null. */
export async function recordingIn(a: ApiAuth, id: string) {
  if (!UUID.test(id)) return null;
  const { data } = await a.db.from("recordings").select(RECORDING_FIELDS).eq("id", id).eq("workspace_id", a.key.workspace_id).is("deleted_at", null).maybeSingle();
  return data;
}

const clock = (s: number, sep: "," | ".") => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}${sep}000`;
};
export function transcriptAs(format: string, segs: { speaker: string | null; start_sec: number; text: string }[]) {
  const end = (i: number) => segs[i + 1]?.start_sec ?? segs[i].start_sec + 5;
  if (format === "txt") return segs.map((s) => `${s.speaker ? `${s.speaker}: ` : ""}${s.text}`).join("\n");
  if (format === "srt") return segs.map((s, i) => `${i + 1}\n${clock(s.start_sec, ",")} --> ${clock(end(i), ",")}\n${s.speaker ? `${s.speaker}: ` : ""}${s.text}\n`).join("\n");
  if (format === "vtt") return `WEBVTT\n\n${segs.map((s, i) => `${clock(s.start_sec, ".")} --> ${clock(end(i), ".")}\n${s.speaker ? `<v ${s.speaker}>` : ""}${s.text}\n`).join("\n")}`;
  return null;
}
