import { apiError, apiJson, authenticate } from "@/lib/api/v1";

// GET /api/v1/action-items: action items across the workspace's recordings, newest first. ?done=true|false, ?limit (max 500).
export async function GET(req: Request) {
  const a = await authenticate(req);
  if (a instanceof Response) return a;
  const url = new URL(req.url);
  const limit = Math.min(500, Math.max(1, Number(url.searchParams.get("limit")) || 100));
  let q = a.db.from("action_items").select("id, recording_id, text, owner_name, done, created_at, recordings!inner(title, workspace_id, deleted_at)")
    .eq("recordings.workspace_id", a.key.workspace_id).is("recordings.deleted_at", null).order("created_at", { ascending: false }).limit(limit);
  const done = url.searchParams.get("done");
  if (done === "true" || done === "false") q = q.eq("done", done === "true");
  const { data, error } = await q;
  if (error) return apiError(500, "server_error", "Couldn't load action items.");
  return apiJson({ data: data.map(({ recordings: r, ...i }) => ({ ...i, recording_title: (r as unknown as { title: string }).title })) });
}
