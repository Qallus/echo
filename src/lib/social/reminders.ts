import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PROVIDER_LABEL } from "./types";

// LinkedIn sign-ins last 60 days and can't be renewed automatically (LinkedIn
// only gives refresh tokens to approved partners). A week before one runs
// out, the person who connected it gets one notification to reconnect.
// Runs from the scheduled job with the service role.

const WEEK = 7 * 86_400_000;

export async function remindExpiringSocial(db: SupabaseClient): Promise<number> {
  const { data } = await db.from("social_accounts")
    .select("id, name, provider, expires_at, connected_by")
    .eq("status", "active").not("expires_at", "is", null).not("connected_by", "is", null)
    .lte("expires_at", new Date(Date.now() + WEEK).toISOString());
  let sent = 0;
  for (const a of (data ?? []) as { id: string; name: string; provider: keyof typeof PROVIDER_LABEL; expires_at: string; connected_by: string }[]) {
    // One reminder per sign-in: a reconnect gives a new expiry date.
    const { count } = await db.from("notifications").select("id", { count: "exact", head: true })
      .eq("user_id", a.connected_by).eq("type", "social_expiring").contains("data", { account_id: a.id, expires_at: a.expires_at });
    if (count) continue;
    const days = Math.ceil((new Date(a.expires_at).getTime() - Date.now()) / 86_400_000);
    const site = PROVIDER_LABEL[a.provider];
    const { error } = await db.from("notifications").insert({
      user_id: a.connected_by, type: "social_expiring", url: "/admin/social",
      title: days > 0 ? `Reconnect ${site} within ${days} day${days === 1 ? "" : "s"}` : `${site} needs reconnecting`,
      body: `${a.name}'s ${site} sign-in ${days > 0 ? "runs out soon" : "has run out"}. Scheduled posts to it will fail until you click Connect ${site} in Admin → Social.`,
      data: { account_id: a.id, expires_at: a.expires_at },
    });
    if (!error) sent++;
  }
  return sent;
}
