import { apiError, apiJson, authenticate, recordingIn, transcriptAs } from "@/lib/api/v1";

const TYPES: Record<string, string> = { txt: "text/plain", srt: "application/x-subrip", vtt: "text/vtt" };

// GET /api/v1/recordings/{id}/transcript: speaker-labelled segments. ?format=json (default), txt, srt or vtt.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await authenticate(req);
  if (a instanceof Response) return a;
  const rec = await recordingIn(a, (await params).id);
  if (!rec) return apiError(404, "not_found", "No recording with that id in this workspace.");
  const { data: segs } = await a.db.from("transcript_segments").select("position, speaker, start_sec, text").eq("recording_id", rec.id).order("position").limit(20000);
  const format = new URL(req.url).searchParams.get("format") ?? "json";
  const text = transcriptAs(format, segs ?? []);
  if (text !== null) return new Response(text, { headers: { "content-type": `${TYPES[format]}; charset=utf-8`, "cache-control": "no-store" } });
  return apiJson({ data: segs ?? [] });
}
