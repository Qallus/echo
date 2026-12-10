import "server-only";
import { SipClient } from "livekit-server-sdk";
import { secrets } from "@/lib/secrets";
import type { LiveKitConfig } from "./livekit";

// Phone dial-in for video meetings. A caller rings the dial-in number (a
// Twilio number whose "A call comes in" URL is /api/webhooks/twilio/video-dialin),
// enters the meeting's 8-digit PIN, and Twilio dials the LiveKit SIP service
// at sip:<room name>@<VIDEO_SIP_HOST>. A "callee" dispatch rule puts the call
// in the room of that name, and the trunk's username and password make sure
// only our Twilio account can reach it.

export const SIP_USERNAME = "redial";
const TRUNK_NAME = "Redial dial-in (Twilio)";
const RULE_NAME = "Redial dial-in: room from the SIP address";

export type DialIn = { number: string; host: string; password: string };

export async function dialInConfig(): Promise<DialIn | null> {
  const s = await secrets("VIDEO_DIALIN_NUMBER", "VIDEO_SIP_HOST", "VIDEO_SIP_PASSWORD");
  if (!s.VIDEO_DIALIN_NUMBER || !s.VIDEO_SIP_HOST || !s.VIDEO_SIP_PASSWORD) return null;
  return { number: s.VIDEO_DIALIN_NUMBER, host: s.VIDEO_SIP_HOST.replace(/^sips?:/, "").replace(/\/$/, ""), password: s.VIDEO_SIP_PASSWORD };
}

/** The number guests see and dial, without the SIP details. */
export async function dialInNumber(): Promise<string | null> {
  return (await dialInConfig())?.number ?? null;
}

/** "1234 5678": easier to read and type. */
export const formatPin = (pin: string) => `${pin.slice(0, 4)} ${pin.slice(4)}`;

/** "+1 (602) 555-0100" for US numbers, as given otherwise. */
export function formatNumber(n: string) {
  const m = n.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  return m ? `+1 (${m[1]}) ${m[2]}-${m[3]}` : n;
}

export const sipUri = (cfg: DialIn, room: string) => `sip:${room}@${cfg.host};transport=tcp`;

function sipClient(lk: LiveKitConfig) {
  return new SipClient(lk.url.replace(/^ws(s?):\/\//, "http$1://"), lk.key, lk.secret);
}

/** Creates (or refreshes) the inbound trunk and dispatch rule on our LiveKit
 *  server. Safe to run again: it replaces the ones it made before. */
export async function connectDialIn(lk: LiveKitConfig, cfg: DialIn): Promise<{ trunkId: string; ruleId: string }> {
  const sip = sipClient(lk);
  const [trunks, rules] = await Promise.all([sip.listSipInboundTrunk(), sip.listSipDispatchRule()]);
  for (const r of rules.filter((r) => r.name === RULE_NAME)) await sip.deleteSipDispatchRule(r.sipDispatchRuleId);
  for (const t of trunks.filter((t) => t.name === TRUNK_NAME)) await sip.deleteSipTrunk(t.sipTrunkId);
  const trunk = await sip.createSipInboundTrunk(TRUNK_NAME, [], { authUsername: SIP_USERNAME, authPassword: cfg.password });
  const rule = await sip.createSipDispatchRule(
    { type: "callee", roomPrefix: "", randomize: false },
    { name: RULE_NAME, trunkIds: [trunk.sipTrunkId], attributes: { "redial.source": "dial-in" } },
  );
  return { trunkId: trunk.sipTrunkId, ruleId: rule.sipDispatchRuleId };
}

/** Whether our trunk and rule are on the LiveKit server. */
export async function dialInConnected(lk: LiveKitConfig): Promise<boolean> {
  try {
    const sip = sipClient(lk);
    const [trunks, rules] = await Promise.all([sip.listSipInboundTrunk(), sip.listSipDispatchRule()]);
    return trunks.some((t) => t.name === TRUNK_NAME) && rules.some((r) => r.name === RULE_NAME);
  } catch {
    return false;
  }
}
