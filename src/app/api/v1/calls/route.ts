import { CALL_FIELDS, apiError, apiJson, authenticate, before, nextCursor, pageParams, sinceParam } from "@/lib/api/v1";

// GET /api/v1/calls: calls on Redial lines owned by the person who made the
// key, newest first. Only for keys made with "Include my calls".
// ?limit, ?cursor, ?since, ?direction=inbound|outbound.
export async function GET(req: Request) {
  const a = await authenticate(req);
  if (a instanceof Response) return a;
  if (!a.key.include_calls) return apiError(403, "forbidden", "This API key doesn't include calls. Make a key with Include my calls.");
  const url = new URL(req.url);
  const { limit, cursor } = pageParams(url);
  let q = a.db.from("redial_calls").select(CALL_FIELDS).eq("owner_id", a.key.created_by)
    .order("started_at", { ascending: false }).order("id", { ascending: false }).limit(limit + 1);
  const since = sinceParam(url, "since");
  if (since) q = q.gte("started_at", since);
  const dir = url.searchParams.get("direction");
  if (dir === "outbound") q = q.eq("direction", "outbound");
  else if (dir === "inbound") q = q.or("direction.is.null,direction.neq.outbound");
  if (cursor) q = q.or(before("started_at", cursor));
  const { data, error } = await q;
  if (error) return apiError(500, "server_error", "Couldn't load calls.");
  return apiJson({ data: data.slice(0, limit), next_cursor: nextCursor(data, limit, (c) => c.started_at) });
}
