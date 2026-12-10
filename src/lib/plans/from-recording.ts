"use server";

import { revalidatePath } from "next/cache";
import { isUuid, requireUser } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

// "Send to plan": a recording's action items become tasks on a plan. Runs as
// the signed-in person, so RLS decides which items they can read and which
// plans they can edit. Items already on that plan are skipped.

export async function sendActionItemsToPlan(planId: string, itemIds: string[]): Promise<{ ok?: string; error?: string }> {
  await requireUser();
  const ids = [...new Set(itemIds)].filter(isUuid).slice(0, 100);
  if (!isUuid(planId) || !ids.length) return { error: "Pick a plan and at least one item." };
  const supabase = await createClient();

  const [{ data: items }, { data: already }, { count }] = await Promise.all([
    supabase.from("action_items").select("id, text, owner_name, recording_id, position").in("id", ids).order("position"),
    supabase.from("plan_tasks").select("source_action_item_id").eq("plan_id", planId).in("source_action_item_id", ids),
    supabase.from("plan_tasks").select("id", { count: "exact", head: true }).eq("plan_id", planId),
  ]);
  if (!items?.length) return { error: "Those action items weren't found." };
  const skip = new Set((already ?? []).map((t) => t.source_action_item_id));
  const fresh = items.filter((i) => !skip.has(i.id));
  if (!fresh.length) return { ok: "Already on that plan." };

  const rows = fresh.map((i, n) => ({
    plan_id: planId, title: i.text.slice(0, 300), position: (count ?? 0) + n, source_action_item_id: i.id,
    notes: [i.owner_name ? `Owner: ${i.owner_name}` : "", `From recording: /recordings/${i.recording_id}`].filter(Boolean).join("\n"),
  }));
  const { error } = await supabase.from("plan_tasks").insert(rows);
  if (error) return { error: error.code === "23505" ? "Already on that plan." : "You can't add tasks to that plan." };
  revalidatePath(`/admin/plans/${planId}`);
  const extra = skip.size ? ` (${skip.size} already there)` : "";
  return { ok: `${fresh.length} task${fresh.length === 1 ? "" : "s"} added${extra}.` };
}
