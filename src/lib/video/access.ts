import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { featureQuantity, isStaff } from "@/lib/billing/features";
import { readVideoLimits, type VideoLimits } from "./limits-shared";

// Who can use Video. Staff always can. Everyone else once it's opened in
// Admin -> Billing -> Video: either every signed-in person, or only people
// with the Video bolt-on (catalog product id "video", added when pricing is
// decided). Reads with the caller's client.

export async function loadVideoLimits(db: SupabaseClient): Promise<VideoLimits> {
  const { data } = await db.from("platform_settings").select("value").eq("key", "video").maybeSingle();
  return readVideoLimits(data?.value);
}

export type VideoAccess = { allowed: boolean; staff: boolean; limits: VideoLimits };

export async function videoAccess(db: SupabaseClient): Promise<VideoAccess> {
  const [limits, staff, { data: { user } }] = await Promise.all([loadVideoLimits(db), isStaff(db), db.auth.getUser()]);
  if (staff) return { allowed: true, staff, limits };
  if (!user || !limits.open) return { allowed: false, staff, limits };
  if (limits.who === "everyone") return { allowed: true, staff, limits };
  return { allowed: (await featureQuantity(db, user.id, "video")) > 0, staff, limits };
}

/** For the sidebar: one check per request. */
export const canUseVideo = cache(async (db: SupabaseClient) => (await videoAccess(db)).allowed);
