import { NextResponse, type NextRequest } from "next/server";
import { runAutomations } from "@/lib/automations/engine";
import { secretMatches } from "@/lib/notify/senders";
import { createAdminClient } from "@/lib/supabase/admin";

// Called by the database (private.automation_ping, via pg_net) with the shared
// NOTIFY_SECRET when a CRM change or a manual enroll gives automations work.
// No user session, so it uses the service-role client; the engine re-checks
// each automation's publisher at every send.

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  if (!secretMatches(req.headers.get("x-echo-secret"))) return new NextResponse("Forbidden", { status: 403 });
  const result = await runAutomations(createAdminClient(), 25_000).catch((e) => {
    console.error("[automations run]", e);
    return { enrolled: 0, advanced: 0 };
  });
  return NextResponse.json({ ok: true, ...result });
}
