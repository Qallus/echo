"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/admin/guard";
import { adminAutomation, type AdminAutomationDetail } from "@/lib/automations/data";
import { createClient } from "@/lib/supabase/server";

// Staff review of any workspace's automation (Admin → Automation → All
// workspaces). Turning one off pauses it and stops its workspace switching it
// back on; the SQL functions check workspaces.manage and write the audit log.

type Result = { ok?: string; error?: string };

export async function reviewAutomation(id: string): Promise<{ detail?: AdminAutomationDetail; error?: string }> {
  const detail = await adminAutomation(id);
  return detail ? { detail } : { error: "That automation is gone." };
}

export async function turnOffAutomation(id: string, reason: string): Promise<Result> {
  await requireStaff("workspaces.manage");
  const clean = reason.trim().slice(0, 300);
  if (!clean) return { error: "Say why it's being turned off. The workspace sees this." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("automation_admin_disable", { p_automation: id, p_reason: clean });
  if (error) return { error: error.code === "42501" ? "You need permission to manage workspaces (and a verified sign-in)." : error.message };
  revalidatePath("/admin/automation");
  return { ok: "Turned off. It's paused, and its workspace can't turn it back on until you do." };
}

export async function turnOnAutomation(id: string): Promise<Result> {
  await requireStaff("workspaces.manage");
  const supabase = await createClient();
  const { error } = await supabase.rpc("automation_admin_enable", { p_automation: id });
  if (error) return { error: error.code === "42501" ? "You need permission to manage workspaces (and a verified sign-in)." : error.message };
  revalidatePath("/admin/automation");
  return { ok: "Allowed again. It stays paused until its owner resumes it." };
}
