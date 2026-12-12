import { getUser } from "@/lib/data";
import { VOICES } from "@/lib/redial/types";
import { synthesize } from "@/lib/studio/tts";

export const maxDuration = 30;

// POST /api/redial/voice-preview {voice, text}: the person's own greeting,
// spoken in the voice they picked, so they hear what callers will hear.
// Signed-in only, short text, and a few tries a minute per person.
const MAX_CHARS = 500;
const recent = new Map<string, number[]>();
function allowed(userId: string) {
  const now = Date.now(), hits = (recent.get(userId) ?? []).filter((t) => now - t < 60_000);
  if (hits.length >= 6) return false;
  hits.push(now);
  recent.set(userId, hits);
  if (recent.size > 5000) recent.delete(recent.keys().next().value!);
  return true;
}

export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return Response.json({ error: "Sign in to hear your greeting." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { voice?: unknown; text?: unknown };
  const voice = typeof body.voice === "string" ? body.voice : "";
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!VOICES.some((v) => v.id === voice)) return Response.json({ error: "Choose a voice." }, { status: 400 });
  if (!text || text.length > MAX_CHARS) return Response.json({ error: "Write a greeting first." }, { status: 400 });
  if (!allowed(user.id)) return Response.json({ error: "Give it a moment, then try again." }, { status: 429 });
  const r = await synthesize("xai", { script: text, voice, speed: 1 });
  if (!("buffer" in r)) return Response.json({ error: "Couldn't make the audio right now. Try again." }, { status: 503 });
  return new Response(new Uint8Array(r.buffer), { headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store" } });
}
