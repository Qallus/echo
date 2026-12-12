import { getUser } from "@/lib/data";
import { VOICES } from "@/lib/redial/types";
import { synthesize } from "@/lib/studio/tts";

export const maxDuration = 30;

// GET /api/redial/voice-sample/<voice>: a short sample of one of the
// assistant's voices, so people can hear them before they pick. The same line
// in every voice, made once per server and kept in memory (five tiny clips).
const LINE = "Hi, I'm your Redial assistant. I answer your calls, find out who's calling and why, and send you a message right away.";
const made = new Map<string, Promise<Buffer | null>>();

function sample(voice: string) {
  let clip = made.get(voice);
  if (!clip) {
    clip = synthesize("xai", { script: LINE, voice, speed: 1 }).then((r) => ("buffer" in r ? r.buffer : null));
    made.set(voice, clip);
    clip.then((b) => { if (!b) made.delete(voice); }); // try again next time
  }
  return clip;
}

export async function GET(_req: Request, { params }: { params: Promise<{ voice: string }> }) {
  if (!(await getUser())) return new Response("Sign in to hear voice samples.", { status: 401 });
  const { voice } = await params;
  if (!VOICES.some((v) => v.id === voice)) return new Response("Unknown voice.", { status: 404 });
  const clip = await sample(voice);
  if (!clip) return new Response("This voice sample isn't available right now.", { status: 503 });
  return new Response(new Uint8Array(clip), { headers: { "Content-Type": "audio/wav", "Cache-Control": "private, max-age=86400" } });
}
