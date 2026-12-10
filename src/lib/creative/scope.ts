import "server-only";
import { notFound } from "next/navigation";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireStaff } from "@/lib/admin/guard";
import { isStaff } from "@/lib/billing/features";
import { createClient } from "@/lib/supabase/server";
import { readDesignLimits } from "./limits-shared";

// Whose designs you're working on. Staff make Redial's own (workspace_id null,
// files under redial/). Everyone else makes their own, in their Personal
// workspace (files under ws/<workspace id>/). RLS is the real check.

export type DesignScope = { staff: boolean; workspaceId: string | null; prefix: string };

/** The storage folder for a design or kit in this workspace (null = Redial's own). */
export const filesPrefix = (workspaceId: string | null | undefined) => (workspaceId ? `ws/${workspaceId}` : "redial");

export async function scopeFor(db: SupabaseClient): Promise<DesignScope> {
  const { data: { user } } = await db.auth.getUser();
  if (!user) throw new Error("Sign in first.");
  if (await isStaff(db)) return { staff: true, workspaceId: null, prefix: "redial" };
  const { data } = await db.from("workspace_members").select("workspace_id, workspaces!inner(is_personal)")
    .eq("user_id", user.id).eq("workspaces.is_personal", true).limit(1).maybeSingle();
  if (!data) throw new Error("Your personal workspace wasn't found.");
  return { staff: false, workspaceId: data.workspace_id, prefix: filesPrefix(data.workspace_id) };
}

/** The signed-in person's scope (once per request). */
export const designScope = cache(async () => scopeFor(await createClient()));

/** Whether Design is open to everyone (Admin -> Billing -> Design). Off: staff only. */
export const designOpen = cache(async () => {
  const db = await createClient();
  const { data } = await db.from("platform_settings").select("value").eq("key", "design").maybeSingle();
  return readDesignLimits(data?.value).open;
});

/** For pages and actions: staff need the CRM permission (as before); anyone
 *  else signed in works on their own designs, once Design is open to users. */
export async function requireDesign(permission: "crm.view" | "crm.manage" = "crm.manage"): Promise<DesignScope> {
  const scope = await designScope();
  if (scope.staff) await requireStaff(permission);
  else if (!(await designOpen())) notFound();
  return scope;
}

type Filterable<T> = { eq(column: string, value: string): T; is(column: string, value: null): T };

/** Limits a query to the scope's rows (`workspace_id`). */
export function inScope<T>(q: T, scope: Pick<DesignScope, "workspaceId">): T {
  const b = q as unknown as Filterable<T>;
  return scope.workspaceId ? b.eq("workspace_id", scope.workspaceId) : b.is("workspace_id", null);
}
