import { RECORDING_FIELDS, apiError, apiJson, authenticate } from "@/lib/api/v1";

// GET /api/v1/search?q=: recordings in the workspace whose title or summary matches (up to 25).
export async function GET(req: Request) {
  const a = await authenticate(req);
  if (a instanceof Response) return a;
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim();
  if (q.length < 2 || q.length > 100) return apiError(400, "bad_request", "Send ?q= with 2 to 100 characters.");
  const like = `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
  const [byTitle, bySummary] = await Promise.all([
    a.db.from("recordings").select(RECORDING_FIELDS).eq("workspace_id", a.key.workspace_id).is("deleted_at", null).ilike("title", like).limit(25),
    a.db.from("summaries").select(`recordings!inner(${RECORDING_FIELDS}, workspace_id, deleted_at)`).eq("recordings.workspace_id", a.key.workspace_id)
      .is("recordings.deleted_at", null).ilike("overview", like).limit(25),
  ]);
  const found = new Map<string, Record<string, unknown>>();
  for (const r of byTitle.data ?? []) found.set(r.id, r);
  for (const s of bySummary.data ?? []) {
    const { workspace_id: _w, deleted_at: _d, ...r } = s.recordings as unknown as Record<string, unknown> & { id: string };
    if (!found.has(r.id)) found.set(r.id, r);
  }
  return apiJson({ data: [...found.values()].slice(0, 25) });
}
