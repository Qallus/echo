"use server";

import { revalidatePath } from "next/cache";
import { adminAudit } from "@/lib/admin/audit";
import { requireStaff } from "@/lib/admin/guard";
import { isUuid } from "@/lib/data";
import { siteOrigin } from "@/lib/site";
import { emailHtml, sendEmail } from "@/lib/notify/senders";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type Result = { error?: string; ok?: string };

// Each action: requireStaff (MFA + permission), then a database function that
// checks the permission again and writes the audit log, and only then any
// Supabase admin API call (the approved service-role exception, see admin.ts).

// Locks the account: blocks workspace data at once (RLS), ends every session,
// and bans sign-in until restored.
export async function suspendUser(userId: string, reason: string): Promise<Result> {
  await requireStaff("users.manage");
  if (!isUuid(userId)) return { error: "Invalid user." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_suspend_user", { p_user: userId, p_reason: reason.slice(0, 500) });
  if (error) return { error: error.message };
  const ban = await createAdminClient().auth.admin.updateUserById(userId, { ban_duration: "876000h" });
  if (ban.error) return { error: `Suspended in Echo, but sign-in couldn't be blocked: ${ban.error.message}` };
  revalidatePath(`/admin/users/${userId}`);
  return { ok: "Suspended. They've been signed out and can't sign in." };
}

export async function restoreUser(userId: string): Promise<Result> {
  await requireStaff("users.manage");
  if (!isUuid(userId)) return { error: "Invalid user." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_restore_user", { p_user: userId });
  if (error) return { error: error.message };
  const unban = await createAdminClient().auth.admin.updateUserById(userId, { ban_duration: "none" });
  if (unban.error) return { error: `Restored in Echo, but sign-in is still blocked: ${unban.error.message}` };
  revalidatePath(`/admin/users/${userId}`);
  return { ok: "Restored. They can sign in again." };
}

// Unlimited plan: no monthly limit on screening minutes, Echo minutes or texts,
// without a paid subscription (owners, staff, test accounts).
export async function setUnlimited(userId: string, on: boolean, reason?: string): Promise<Result> {
  await requireStaff("users.manage");
  if (!isUuid(userId)) return { error: "Invalid user." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_unlimited", { p_user: userId, p_on: on, p_reason: reason?.slice(0, 500) ?? null });
  if (error) return { error: error.message };
  revalidatePath(`/admin/users/${userId}`);
  return { ok: on ? "Unlimited plan on. Their minutes and texts have no monthly limit." : "Unlimited plan off. Their normal plan limits apply again." };
}

export async function signOutUserEverywhere(userId: string): Promise<Result> {
  await requireStaff("users.manage");
  if (!isUuid(userId)) return { error: "Invalid user." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_sign_out_user", { p_user: userId });
  if (error) return { error: error.message };
  revalidatePath(`/admin/users/${userId}`);
  return { ok: "Signed out on every device." };
}

// Deletes an account for good (their request, or by law): stored files first,
// then the data rows and audit entry (admin_delete_account checks staff, and
// refuses while they pay or own a workspace others use), then the login,
// which removes everything else tied to them. Staff type the email to confirm.
export async function deleteAccount(userId: string, confirmEmail: string): Promise<Result> {
  await requireStaff("users.manage");
  if (!isUuid(userId)) return { error: "Invalid user." };
  const supabase = await createClient();
  const admin = createAdminClient();
  const { data: target } = await admin.auth.admin.getUserById(userId);
  if (!target.user) return { error: "User not found." };
  if ((target.user.email ?? "").toLowerCase() !== confirmEmail.trim().toLowerCase()) return { error: "Type their email exactly to confirm." };
  // 1. Their files (the database call also runs every staff and safety check).
  const { data: files, error: listError } = await supabase.rpc("admin_delete_account_files", { p_user: userId });
  if (listError) return { error: listError.message };
  const byBucket = new Map<string, string[]>();
  for (const f of (files ?? []) as { bucket: string; path: string }[]) byBucket.set(f.bucket, [...(byBucket.get(f.bucket) ?? []), f.path]);
  for (const [bucket, paths] of byBucket) {
    for (let i = 0; i < paths.length; i += 100) {
      const { error } = await admin.storage.from(bucket).remove(paths.slice(i, i + 100));
      if (error) return { error: `Couldn't delete their files in ${bucket}: ${error.message}. Nothing else was deleted; try again.` };
    }
  }
  // Their phone numbers: deleting the line doesn't release the number in Twilio.
  const { data: lines } = await admin.from("redial_lines").select("number").eq("owner_id", userId);
  // 2. Workspaces only they used, with their recordings; writes the audit log.
  const { error: dataError } = await supabase.rpc("admin_delete_account", { p_user: userId });
  if (dataError) return { error: dataError.message };
  // 3. The login and everything tied to it.
  const { error: authError } = await admin.auth.admin.deleteUser(userId);
  if (authError) return { error: `Their data is deleted, but the login couldn't be: ${authError.message}. Try again.` };
  const done = "Your Redial account and data have been deleted, as you asked. Billing records are kept as tax law requires.";
  const mail = target.user.email
    ? await sendEmail(target.user.email, "Your Redial account was deleted", emailHtml({ title: "Your account was deleted", body: done, footer: "This is the last email about this account." }), done)
    : { ok: false };
  revalidatePath("/admin/users");
  const numbers = (lines ?? []).map((l) => l.number).join(", ");
  return { ok: `Deleted ${target.user.email}: ${files?.length ?? 0} files, their workspaces and their login.${mail.ok ? " They were emailed." : " The confirmation email couldn't be sent."}${numbers ? ` Release in Twilio to stop paying for: ${numbers}.` : ""}` };
}

// Emails an invitation to create an Echo account.
export async function inviteUser(email: string): Promise<Result> {
  await requireStaff("users.manage");
  const clean = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return { error: "Enter a valid email address." };
  const supabase = await createClient();
  // The audit call doubles as the database-side staff check before the admin API.
  const { error: auditError } = await supabase.rpc("admin_audit", { p_action: "user.invite", p_target_type: "email", p_target_id: clean });
  if (auditError) return { error: auditError.message };
  const { error } = await createAdminClient().auth.admin.inviteUserByEmail(clean, {
    redirectTo: `${await siteOrigin()}/auth/callback?next=/reset-password`,
  });
  if (error) {
    await adminAudit(supabase, "user.invite_failed", { type: "email", id: clean }, { error: error.message });
    return { error: error.message.includes("already") ? "That email already has an Echo account." : error.message };
  }
  revalidatePath("/admin/users");
  return { ok: `Invitation sent to ${clean}.` };
}

export async function transferWorkspace(workspaceId: string, newOwnerId: string): Promise<Result> {
  await requireStaff("workspaces.manage");
  if (!isUuid(workspaceId) || !isUuid(newOwnerId)) return { error: "Invalid workspace or member." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_transfer_workspace", { p_workspace: workspaceId, p_new_owner: newOwnerId });
  if (error) return { error: error.message };
  revalidatePath(`/admin/workspaces/${workspaceId}`);
  return { ok: "Ownership transferred. The previous owner is now an admin." };
}
