"use server";

import { revalidatePath } from "next/cache";
import { adminAudit } from "@/lib/admin/audit";
import { requireStaff } from "@/lib/admin/guard";
import { createClient } from "@/lib/supabase/server";
import { readDesignLimits, type DesignLimits } from "./limits-shared";

/** Admin -> Billing -> Design: the trial, the bolt-on's pictures and the spend cap. */
export async function saveDesignLimits(input: DesignLimits): Promise<{ ok?: string; error?: string }> {
  await requireStaff("billing.manage");
  const value = readDesignLimits(input);
  const db = await createClient();
  const { error } = await db.from("platform_settings").upsert({ key: "design", value });
  if (error) return { error: error.message };
  await adminAudit(db, "settings.design.save", { type: "setting", id: "design" }, value);
  revalidatePath("/admin/billing");
  revalidatePath("/design");
  return { ok: "Saved." };
}
