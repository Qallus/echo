import { after } from "next/server";
import { twiml, verifyTwilio } from "@/lib/comms/twilio";
import { isUuid } from "@/lib/data";
import { returnFromAi } from "@/lib/flows/runner";
import { alertScam } from "@/lib/redial/alerts";
import { autoBlock } from "@/lib/redial/protection";
import { lineSipUris, ringOwner, voicemail } from "@/lib/redial/twiml";
import type { Line } from "@/lib/redial/types";
import { createAdminClient } from "@/lib/supabase/admin";

// The AI conversation has ended (the gateway closed the stream). If a call
// tree's AI step chose a path, the call continues there; if the assistant
// asked to put the caller through, ring the owner; otherwise hang up. If the stream never really ran, fall back to voicemail.

export async function POST(req: Request) {
  const p = await verifyTwilio(req);
  if (!p) return new Response("Invalid signature", { status: 403 });
  const id = new URL(req.url).searchParams.get("call") ?? "";
  if (!isUuid(id)) return twiml("<Hangup/>");
  const db = createAdminClient();
  const { data: call } = await db.from("redial_calls").select("id, status, connect_requested, flow_route, flow_collected, summary, message, verdict, from_number, line:redial_lines(*)").eq("id", id).maybeSingle();
  const line = call?.line as unknown as Line | null;
  if (!call || !line) return twiml("<Hangup/>");

  // Fraud protection: a likely scam never rings through (and its number is
  // blocked when the line allows it); a caller who couldn't be verified
  // leaves a message instead.
  if (call.verdict === "likely_scam") {
    const blocked = await autoBlock(db, line.id, call.from_number);
    await db.from("redial_calls").update({
      status: "completed", ended_at: new Date().toISOString(), category: "spam",
      reason: blocked ? "Stopped a likely scam; number blocked" : "Stopped a likely scam",
    }).eq("id", id).in("status", ["screening"]);
    // Tell the trusted contacts (once per call; see alerts.ts).
    after(() => alertScam(db, id).catch((e) => console.error("[protection alert]", e)));
    return twiml("<Hangup/>");
  }
  if (call.verdict === "unverified" && call.connect_requested) {
    await db.from("redial_calls").update({ connect_requested: false, reason: "Couldn't verify the caller, so not put through" }).eq("id", id);
    call.connect_requested = false;
  }

  // A call tree's AI step sent the caller on: continue down that path.
  if (call.flow_route && !line.paused) {
    const next = await returnFromAi(db, id, call.flow_route, call.flow_collected as Record<string, string> | null);
    await db.from("redial_calls").update({ flow_route: null, flow_collected: null, ...(next ? { status: "ringing" } : {}) }).eq("id", id);
    if (next) return twiml(next);
  }

  const sipUris = call.connect_requested ? await lineSipUris(db, line.id) : [];
  if (call.connect_requested && line.allow_connect && (line.forward_to || sipUris.length) && !line.paused) {
    await db.from("redial_calls").update({ status: "connecting" }).eq("id", id);
    return twiml(ringOwner(line, id, true, sipUris));
  }
  if (call.status === "screening" && !call.summary && !call.message) {
    await db.from("redial_calls").update({ reason: "The assistant couldn't take the call; voicemail instead" }).eq("id", id);
    return twiml(voicemail(id, "Sorry, I can't take your call right now. Please leave your name, number and a message after the tone."));
  }
  await db.from("redial_calls").update({ status: call.message ? "message" : "completed", ended_at: new Date().toISOString() }).eq("id", id).in("status", ["screening"]);
  return twiml("<Hangup/>");
}
