"use server";

import { revalidatePath } from "next/cache";
import { adminAudit } from "@/lib/admin/audit";
import { requireStaff } from "@/lib/admin/guard";
import { CONVERSIONS, LABEL_PATTERN, TAG_FIELDS, readTags, type TrackingTags } from "@/lib/settings/tracking";
import { createClient } from "@/lib/supabase/server";

// Admin -> Settings -> Tracking tags. Each ID must match its network's format
// (it goes into a script on every public page). Needs settings.manage; audited.
export async function saveTrackingTags(input: TrackingTags): Promise<{ ok?: string; error?: string }> {
  await requireStaff("settings.manage");
  for (const f of TAG_FIELDS) {
    const s = String(input?.[f.key] ?? "").trim();
    if (s && !f.pattern.test(s)) return { error: `${f.label} doesn't look right. It should look like ${f.example}.` };
  }
  for (const c of CONVERSIONS) {
    const s = String(input?.adsLabels?.[c] ?? "").trim();
    if (s && !LABEL_PATTERN.test(s)) return { error: "A Google Ads conversion label should be letters, numbers, - or _ (like AbC-D_efG123)." };
  }
  const value = readTags(input);
  const supabase = await createClient();
  const { error } = await supabase.from("platform_settings").upsert({ key: "tracking_tags", value }, { onConflict: "key" });
  if (error) return { error: error.message };
  const on = TAG_FIELDS.filter((f) => value[f.key]).map((f) => f.key);
  await adminAudit(supabase, "settings.tracking_tags.save", { type: "setting", id: "tracking_tags" }, { on });
  revalidatePath("/", "layout");
  return { ok: on.length ? "Saved. Tags load on the public pages for visitors who accept cookies." : "Saved. No tags are on." };
}
