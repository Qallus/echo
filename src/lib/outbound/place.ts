import "server-only";
import { twilioRequest } from "@/lib/comms/twilio";
import { siteUrl } from "@/lib/notify/senders";

// Places one outbound AI call for a target (a person on an agent's list).
// Twilio calls /api/webhooks/twilio/outbound-ai when they answer, which
// connects the AI. Answering-machine detection runs alongside it (no dead
// air) and reports after the beep, so a voicemail can be left (step=amd).
export async function placeOutboundCall(targetId: string, to: string, from: string) {
  const hook = (step?: string) => siteUrl(`/api/webhooks/twilio/outbound-ai?target=${targetId}${step ? `&step=${step}` : ""}`);
  const r = await twilioRequest("/Calls.json", {
    To: to, From: from, Url: hook(), Method: "POST", Timeout: "30",
    MachineDetection: "DetectMessageEnd", AsyncAmd: "true", AsyncAmdStatusCallback: hook("amd"), AsyncAmdStatusCallbackMethod: "POST",
    StatusCallback: hook("status"), StatusCallbackEvent: "completed",
    Record: "true", RecordingStatusCallback: hook("recording"), RecordingStatusCallbackEvent: "completed",
  });
  if (!r.ok) console.error("[outbound] place call", r.status, (r.data as { message?: string }).message);
  return r.ok;
}
