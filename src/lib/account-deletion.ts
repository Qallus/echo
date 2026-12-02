"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

// "Delete my account" (Settings -> Account, the app, and /delete-account).
// A request is a row the person owns (RLS); staff finish it in Admin -> Users
// within 30 days, and the person can cancel until then.

type Result = { ok?: string; error?: string };

export type DeletionRequest = { requested_at: string; cancelled_at: string | null } | null;

export async function getDeletionRequest(): Promise<DeletionRequest> {
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.from("account_deletion_requests").select("requested_at, cancelled_at").eq("user_id", user.id).maybeSingle();
  return error ? null : data;
}

export async function requestAccountDeletion(reason: string, source: "web" | "app" = "web"): Promise<Result> {
  const user = await requireUser();
  const supabase = await createClient();
  const row = { reason: reason.trim().slice(0, 1000) || null, source, requested_at: new Date().toISOString(), cancelled_at: null };
  // Update a cancelled request, or add the first one. Not an upsert: that
  // would also rewrite user_id, which people aren't allowed to change.
  const again = await supabase.from("account_deletion_requests").update(row).eq("user_id", user.id).select("user_id");
  const { error } = again.error || again.data.length ? again : await supabase.from("account_deletion_requests").insert({ user_id: user.id, ...row });
  if (error) return { error: (error.code === "PGRST205" || error.code === "42P01") ? "Account deletion isn't available yet. Email support@redial.si and we'll do it for you." : error.message };
  revalidatePath("/settings/account");
  return { ok: "Request received. We'll delete your account and data within 30 days and email you when it's done. You can cancel until then." };
}

export async function cancelAccountDeletion(): Promise<Result> {
  const user = await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.from("account_deletion_requests").update({ cancelled_at: new Date().toISOString() }).eq("user_id", user.id).is("cancelled_at", null);
  if (error) return { error: error.message };
  revalidatePath("/settings/account");
  return { ok: "Cancelled. Your account stays as it is." };
}
