import { CALL_FIELDS, UUID, apiError, apiJson, authenticate } from "@/lib/api/v1";

// GET /api/v1/calls/{id}: one call with the assistant's conversation and notes.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await authenticate(req);
  if (a instanceof Response) return a;
  if (!a.key.include_calls) return apiError(403, "forbidden", "This API key doesn't include calls.");
  const id = (await params).id;
  if (!UUID.test(id)) return apiError(404, "not_found", "No call with that id.");
  const { data } = await a.db.from("redial_calls").select(`${CALL_FIELDS}, transcript, notes`).eq("id", id).eq("owner_id", a.key.created_by).maybeSingle();
  if (!data) return apiError(404, "not_found", "No call with that id.");
  return apiJson({ data });
}
