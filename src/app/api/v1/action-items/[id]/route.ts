import { UUID, apiError, apiJson, authenticate } from "@/lib/api/v1";

// PATCH /api/v1/action-items/{id} with {"done": true|false}. Needs a read-and-write key.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await authenticate(req, "write");
  if (a instanceof Response) return a;
  const id = (await params).id;
  const body = (await req.json().catch(() => null)) as { done?: unknown } | null;
  if (typeof body?.done !== "boolean") return apiError(400, "bad_request", 'Send JSON like {"done": true}.');
  if (!UUID.test(id)) return apiError(404, "not_found", "No action item with that id in this workspace.");
  const { data: item } = await a.db.from("action_items").select("id, recordings!inner(workspace_id, deleted_at)")
    .eq("id", id).eq("recordings.workspace_id", a.key.workspace_id).is("recordings.deleted_at", null).maybeSingle();
  if (!item) return apiError(404, "not_found", "No action item with that id in this workspace.");
  const { data, error } = await a.db.from("action_items").update({ done: body.done }).eq("id", item.id).select("id, recording_id, text, owner_name, done").single();
  if (error) return apiError(500, "server_error", "Couldn't update the action item.");
  return apiJson({ data });
}
