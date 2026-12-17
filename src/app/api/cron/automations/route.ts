import { timingSafeEqual } from "node:crypto";
import { runAutomations } from "@/lib/automations/engine";
import { secret } from "@/lib/secrets";
import { createAdminClient } from "@/lib/supabase/admin";

// Scheduled job (a Coolify scheduled task every minute):
//   curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://redial.si/api/cron/automations
// Wakes people whose Wait block is over, picks up CRM events the database
// ping missed, and enrolls stalled deals. The 5-minute comms cron runs the
// same engine as a fallback.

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
  const result = await runAutomations(createAdminClient(), 45_000).catch((e) => {
    console.error("[automations cron]", e);
    return { enrolled: 0, advanced: 0 };
  });
  return Response.json({ ok: true, ...result });
}

export const GET = run;
export const POST = run;
