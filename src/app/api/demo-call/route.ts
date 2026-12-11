import { createHash, randomInt, randomUUID } from "node:crypto";
import { requestIp } from "@/lib/mcp/agents";
import { codeHash, sendSms, toE164 } from "@/lib/notify/senders";
import { createClient } from "@/lib/supabase/server";
import { DEMO_CONSENT, DEMO_ERRORS } from "@/lib/demo-call";

// The homepage demo call, step one: a visitor proves their US mobile number
// with a texted code. No account, so the database functions hold the real
// limits (per number, per visitor, per day); this route adds a quick
// per-instance burst limit and a honeypot. Placing the call comes next.

const hits = new Map<string, number[]>();
function allowed(ip: string) {
  const now = Date.now(), recent = (hits.get(ip) ?? []).filter((t) => now - t < 3600_000);
  if (recent.filter((t) => now - t < 60_000).length >= 5 || recent.length >= 20) return false;
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.delete(hits.keys().next().value!);
  return true;
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const fail = (error: string, status = 400) => Response.json({ error }, { status });

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const ip = requestIp(req) || "unknown";
  if (!allowed(ip)) return fail("That's a lot of tries. Try again in a minute.", 429);
  const supabase = await createClient();

  if (body.action === "verify") {
    const id = str(body.id, 40), code = str(body.code, 12).replace(/\D/g, "");
    if (!id || code.length !== 6) return fail("Enter the 6-digit code.");
    const { data, error } = await supabase.rpc("demo_call_verify", { demo: id, code });
    if (error) return fail("Couldn't check the code. Try again.", 500);
    return data === "verified" ? Response.json({ ok: true }) : fail(DEMO_ERRORS[data as string] ?? "Couldn't check the code.");
  }

  // Bots fill every field; people never see this one.
  if (str(body.company, 100)) return Response.json({ id: randomUUID() });
  if (body.consent !== true) return fail("Tick the box to agree to the text and the call.");
  const phone = toE164(str(body.phone, 30));
  if (!phone) return fail("Enter your mobile number, like (602) 555-0123.");

  const id = randomUUID();
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const ipHash = createHash("sha256").update(`demo:${ip}:${process.env.NOTIFY_SECRET ?? ""}`).digest("hex");
  const { data, error } = await supabase.rpc("demo_call_start", {
    demo: id, first: str(body.firstName, 60), last: str(body.lastName, 60), mail: str(body.email, 254),
    mobile: phone, ip: ipHash, consent: DEMO_CONSENT, hash: codeHash(id, code),
  });
  if (error) return fail("Couldn't start the demo. Try again.", 500);
  if (data !== "ok") return fail(DEMO_ERRORS[data as string] ?? "Couldn't start the demo.", data === "invalid" || data === "not_us" ? 400 : 429);

  const sent = await sendSms(phone, `Your Redial code is ${code}. Enter it to get your call from Ara. Msg & data rates may apply. Reply STOP to opt out.`);
  if (!sent.ok) return fail("Couldn't text that number. Check it and try again.", 502);
  return Response.json({ id });
}
