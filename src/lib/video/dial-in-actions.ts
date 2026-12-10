"use server";

import { adminAudit } from "@/lib/admin/audit";
import { requireStaff } from "@/lib/admin/guard";
import { createClient } from "@/lib/supabase/server";
import { connectDialIn, dialInConfig, dialInConnected } from "./dial-in";
import { liveKitConfig } from "./livekit";

type Result = { ok?: string; error?: string };

/** Admin -> Billing -> Video: set up (or refresh) the LiveKit SIP trunk and
 *  dispatch rule that dial-in calls arrive on. */
export async function connectVideoDialIn(): Promise<Result> {
  await requireStaff("settings.manage");
  const [lk, cfg] = await Promise.all([liveKitConfig(), dialInConfig()]);
  if (!lk) return { error: "Add the LiveKit server URL, API key and secret in Settings -> Integrations first." };
  if (!cfg) return { error: "Add the dial-in number, SIP address and SIP password in Settings -> Integrations -> LiveKit first." };
  try {
    const ids = await connectDialIn(lk, cfg);
    await adminAudit(await createClient(), "video.dialin.connect", { type: "integration", id: "livekit" }, ids);
    return { ok: "Dial-in is connected on the LiveKit server." };
  } catch (e) {
    return { error: `LiveKit said no: ${e instanceof Error ? e.message : String(e)}. Is the SIP service running?` };
  }
}

/** Whether the dial-in trunk and rule are on the LiveKit server (read-only). */
export async function checkVideoDialIn(): Promise<Result> {
  await requireStaff("settings.manage");
  const [lk, cfg] = await Promise.all([liveKitConfig(), dialInConfig()]);
  if (!lk || !cfg) return { error: "Not set up: the LiveKit and dial-in fields in Settings -> Integrations aren't all filled in." };
  return (await dialInConnected(lk)) ? { ok: "Connected." } : { error: "Not connected yet on the LiveKit server. Press Connect dial-in." };
}
