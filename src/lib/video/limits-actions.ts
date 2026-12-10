"use server";

import { revalidatePath } from "next/cache";
import { adminAudit } from "@/lib/admin/audit";
import { requireStaff } from "@/lib/admin/guard";
import { createClient } from "@/lib/supabase/server";
import { readVideoLimits, type VideoLimits } from "./limits-shared";

/** Admin -> Billing -> Video: open Video to users, and its limits. */
export async function saveVideoLimits(input: VideoLimits): Promise<{ ok?: string; error?: string }> {
  await requireStaff("billing.manage");
  const value = readVideoLimits(input);
  const db = await createClient();
  const { error } = await db.from("platform_settings").upsert({ key: "video", value });
  if (error) return { error: error.message };
  await adminAudit(db, "settings.video.save", { type: "setting", id: "video" }, value);
  revalidatePath("/admin/billing");
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}
