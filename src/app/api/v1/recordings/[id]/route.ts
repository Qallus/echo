import { apiError, apiJson, authenticate, recordingIn } from "@/lib/api/v1";

// GET /api/v1/recordings/{id}: the recording with its summary, action items and highlights.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await authenticate(req);
  if (a instanceof Response) return a;
  const rec = await recordingIn(a, (await params).id);
  if (!rec) return apiError(404, "not_found", "No recording with that id in this workspace.");
  const [{ data: summary }, { data: actions }, { data: highlights }] = await Promise.all([
    a.db.from("summaries").select("title, overview, key_points, sections, language, updated_at").eq("recording_id", rec.id).maybeSingle(),
    a.db.from("action_items").select("id, text, owner_name, done, position").eq("recording_id", rec.id).order("position"),
    a.db.from("highlights").select("id, kind, title, text, start_sec").eq("recording_id", rec.id).order("start_sec"),
  ]);
  return apiJson({ data: { ...rec, summary: summary ?? null, action_items: actions ?? [], highlights: highlights ?? [] } });
}
