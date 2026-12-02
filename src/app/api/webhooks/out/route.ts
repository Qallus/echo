import { after, type NextRequest } from "next/server";
import { sendDueWebhooks } from "@/lib/api/webhooks";
import { secretMatches } from "@/lib/notify/senders";
import { createAdminClient } from "@/lib/supabase/admin";

// Called by the database when a webhook is queued, with the shared
// NOTIFY_SECRET. Answers at once and sends in the background.
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  if (!secretMatches(req.headers.get("x-echo-secret"))) return new Response("Forbidden", { status: 403 });
  after(() => sendDueWebhooks(createAdminClient()).catch((e) => console.error("[webhooks out]", e)));
  return Response.json({ ok: true });
}
