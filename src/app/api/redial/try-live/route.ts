import { getUser } from "@/lib/data";
import { callToken, gatewayConfig } from "@/lib/redial/gateway";
import { TRY_SECONDS, tryCallId } from "@/lib/redial/try-live";
import { createClient } from "@/lib/supabase/server";

// POST /api/redial/try-live {lineId}: a ticket for a practice call with your
// own assistant from the browser (the line's owner only). Returns the voice
// gateway's address and a signed token good for 10 minutes. A few practice
// calls a day per person, two minutes each.
const PER_DAY = 15;
const used = new Map<string, number[]>();
function allowed(userId: string) {
  const now = Date.now(), hits = (used.get(userId) ?? []).filter((t) => now - t < 86400_000);
  if (hits.length >= PER_DAY) return false;
  hits.push(now);
  used.set(userId, hits);
  if (used.size > 5000) used.delete(used.keys().next().value!);
  return true;
}

export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return Response.json({ error: "Sign in to try your assistant." }, { status: 401 });
  const { lineId } = (await req.json().catch(() => ({}))) as { lineId?: unknown };
  if (typeof lineId !== "string") return Response.json({ error: "Choose a line." }, { status: 400 });
  const supabase = await createClient();
  const { data: line } = await supabase.from("redial_lines").select("id, owner_id").eq("id", lineId).maybeSingle();
  if (!line || line.owner_id !== user.id) return Response.json({ error: "Only the line's owner can try its assistant." }, { status: 403 });
  const { url, secret, ready } = await gatewayConfig();
  if (!ready || !url || !secret) return Response.json({ error: "Live calls aren't switched on yet." }, { status: 503 });
  if (!allowed(user.id)) return Response.json({ error: "That's all the practice calls for today. Try again tomorrow." }, { status: 429 });
  return Response.json({ url: `${url.replace(/\/+$/, "")}/twilio`, token: callToken(secret, tryCallId(line.id)), seconds: TRY_SECONDS });
}
