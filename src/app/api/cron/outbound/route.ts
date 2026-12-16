import { timingSafeEqual } from "node:crypto";
import { runOutboundDialer } from "@/lib/outbound/dialer";
import { secret } from "@/lib/secrets";
import { createAdminClient } from "@/lib/supabase/admin";

// The AI voice agents' dialer (a Coolify scheduled task every minute):
//   curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://redial.si/api/cron/outbound
// No user session: the shared CRON_SECRET is checked, then the service role
// places the calls that are due (see src/lib/outbound/dialer.ts).

export const maxDuration = 60;

async function authorized(req: Request) {
  const expected = await secret("CRON_SECRET");
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!expected || !given) return false;
  const a = Buffer.from(expected), b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function run(req: Request) {
  if (!(await authorized(req))) return Response.json({ error: "Not allowed." }, { status: 403 });
  const result = await runOutboundDialer(createAdminClient(), 45_000);
  return Response.json({ ok: true, ...result });
}

export const GET = run;
export const POST = run;
