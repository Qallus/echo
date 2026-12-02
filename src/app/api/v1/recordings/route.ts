import { RECORDING_FIELDS, UUID, apiError, apiJson, authenticate, before, nextCursor, pageParams, sinceParam } from "@/lib/api/v1";

const STATUSES = ["uploading", "processing", "transcribed", "generated", "failed"];

// GET /api/v1/recordings: newest first. ?limit, ?cursor, ?status, ?updated_since, ?folder_id.
export async function GET(req: Request) {
  const a = await authenticate(req);
  if (a instanceof Response) return a;
  const url = new URL(req.url);
  const { limit, cursor } = pageParams(url);
  let q = a.db.from("recordings").select(RECORDING_FIELDS).eq("workspace_id", a.key.workspace_id).is("deleted_at", null)
    .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limit + 1);
  const status = url.searchParams.get("status");
  if (status && STATUSES.includes(status)) q = q.eq("status", status);
  const folder = url.searchParams.get("folder_id");
  if (folder && UUID.test(folder)) q = q.eq("folder_id", folder);
  const since = sinceParam(url, "updated_since");
  if (since) q = q.gte("updated_at", since);
  if (cursor) q = q.or(before("created_at", cursor));
  const { data, error } = await q;
  if (error) return apiError(500, "server_error", "Couldn't load recordings.");
  return apiJson({ data: data.slice(0, limit), next_cursor: nextCursor(data, limit, (r) => r.created_at) });
}
