"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { encryptKey } from "@/lib/ai/keys";
import { isUuid, requireUser } from "@/lib/data";
import { publicHost } from "@/lib/flows/http";
import { createClient } from "@/lib/supabase/server";
import { WEBHOOK_EVENTS } from "./webhook-events";

// Developer -> Webhooks. Runs as the signed-in person: RLS lets only a
// workspace's owners and admins add, see and turn off its webhooks.

type Result = { ok?: string; error?: string; secret?: string };

export async function createWebhook(input: { workspaceId: string; url: string; events: string[] }): Promise<Result> {
  const user = await requireUser();
  if (!isUuid(input.workspaceId)) return { error: "Choose a workspace." };
  const events = WEBHOOK_EVENTS.map((e) => e.id).filter((e) => input.events.includes(e));
  if (!events.length) return { error: "Choose at least one event." };
  let url: URL;
  try { url = new URL(input.url.trim()); } catch { return { error: "Enter a full address, like https://example.com/redial." }; }
  if (url.href.length > 500 || !(await publicHost(url))) return { error: "Use a public https:// address." };
  const supabase = await createClient();
  const { count } = await supabase.from("webhook_endpoints").select("id", { count: "exact", head: true }).eq("workspace_id", input.workspaceId).is("removed_at", null);
  if ((count ?? 0) >= 10) return { error: "A workspace can have 10 webhooks. Remove one first." };
  const secret = `whsec_${randomBytes(24).toString("base64url")}`;
  const { error } = await supabase.from("webhook_endpoints").insert({ workspace_id: input.workspaceId, created_by: user.id, url: url.href, secret: encryptKey(secret), events });
  if (error) return { error: error.code === "42501" ? "Only owners and admins of this workspace can add webhooks." : error.message };
  revalidatePath("/developer");
  return { ok: "Webhook added.", secret };
}

async function change(id: string, patch: { active?: boolean; removed_at?: string }, ok: string): Promise<Result> {
  await requireUser();
  if (!isUuid(id)) return { error: "Webhook not found." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("webhook_endpoints").update(patch).eq("id", id).select("id");
  if (error) return { error: error.message };
  if (!data.length) return { error: "Webhook not found." };
  revalidatePath("/developer");
  return { ok };
}

export async function setWebhookActive(id: string, active: boolean) {
  return change(id, { active }, active ? "Turned on." : "Turned off. Nothing more is sent.");
}

export async function removeWebhook(id: string) {
  return change(id, { active: false, removed_at: new Date().toISOString() }, "Removed.");
}
