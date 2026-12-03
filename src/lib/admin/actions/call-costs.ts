"use server";

import { revalidatePath } from "next/cache";
import { adminAudit } from "@/lib/admin/audit";
import { requireStaff } from "@/lib/admin/guard";
import { parseRates, type CallRates } from "@/lib/redial/costs";
import { createClient } from "@/lib/supabase/server";

/** Admin → Billing → Plan profit: the rates used for call costs and plan profit. */
export async function saveCallRates(input: CallRates): Promise<{ ok?: string; error?: string }> {
  await requireStaff("billing.manage");
  const next = parseRates(input);
  const supabase = await createClient();
  const { error } = await supabase.from("platform_settings").upsert({ key: "call_rates", value: next }, { onConflict: "key" });
  if (error) return { error: error.message };
  await adminAudit(supabase, "billing.call_rates.save", { type: "setting", id: "call_rates" }, { to: next });
  revalidatePath("/admin/billing");
  return { ok: "Saved. New calls use these rates." };
}
